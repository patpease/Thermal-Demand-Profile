import { describe, expect, it } from 'vitest';

import { handle, HEADERS } from '../worker/handler';
import type { Env } from '../worker/handler';

/**
 * The three deploy failures the siblings shipped, asserted rather than
 * remembered. `preview:worker` is still the only place the real runtime is
 * true; this catches the logic before it gets there.
 */

const assets = (status: number, body = 'x', headers: Record<string, string> = {}): Env => ({
  ASSETS: { fetch: async () => new Response(body, { status, headers }) },
});

const get = (path: string) => new Request(`https://example.test${path}`);

describe('the Worker', () => {
  it('puts the security headers on assets, not only on the 404', async () => {
    const response = await handle(get('/'), assets(200, '<html>'));
    expect(response.status).toBe(200);
    for (const [key, value] of Object.entries(HEADERS)) {
      expect(response.headers.get(key)).toBe(value);
    }
  });

  it('answers an unknown /api/ path, and /mcp before it exists, with a real 404, not the shell', async () => {
    for (const path of ['/api/nothing', '/api/v1/profiles', '/mcp']) {
      const response = await handle(get(path), assets(200, '<html>'));
      expect(response.status, path).toBe(404);
      expect(response.headers.get('Content-Type'), path).toContain('application/json');
    }
  });

  it('never lets a failed asset inherit the immutable cache rule', async () => {
    const env = assets(404, 'missing', { 'Cache-Control': 'public, max-age=31536000, immutable' });
    const response = await handle(get('/assets/index-abc123.js'), env);
    expect(response.status).toBe(404);
    expect(response.headers.get('Cache-Control')).toBe('no-store');
  });

  it('keeps the asset cache rule on success', async () => {
    const env = assets(200, 'js', { 'Cache-Control': 'public, max-age=31536000, immutable' });
    const response = await handle(get('/assets/index-abc123.js'), env);
    expect(response.headers.get('Cache-Control')).toContain('immutable');
  });
});

describe('the content security policy', () => {
  const csp = HEADERS['Content-Security-Policy']!;
  const directive = (name: string) =>
    csp.split('; ').find((d) => d.startsWith(`${name} `)) ?? '';

  it('sends HSTS', async () => {
    const response = await handle(get('/'), assets(200, '<html>'));
    expect(response.headers.get('Strict-Transport-Security')).toContain('max-age=31536000');
  });

  it('never allows unsafe-inline or unsafe-eval', () => {
    expect(csp).not.toContain('unsafe-inline');
    expect(csp).not.toContain('unsafe-eval');
  });

  it('names exactly the third-party origins the plan allows', () => {
    const origins = new Set(csp.match(/https:\/\/[a-z0-9.-]+/g));
    expect([...origins].sort()).toEqual([
      'https://cloudflareinsights.com',
      'https://static.cloudflareinsights.com',
    ]);
  });

  it('lets the engine Web Worker start from our own origin only', () => {
    expect(directive('worker-src')).toBe("worker-src 'self'");
  });

  it('names no weather origin: weather reaches the browser through /api/*', () => {
    expect(csp).not.toContain('open-meteo');
  });
});
