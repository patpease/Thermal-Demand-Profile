import { describe, expect, it } from 'vitest';

import { unzip } from '../src/api/zip';
import { apiRun } from '../src/io/apiRun';
import { EXAMPLE_PROJECT } from '../src/model/project';
import { handle } from '../worker/handler';
import { env, openMeteo } from './helpers/worker';

const ORIGIN = 'https://thermaldemand.example';
const place = { label: 'Boston, Massachusetts, United States', latitude: 42.35843, longitude: -71.05977, kind: 'geocoded' as const, county: null };
const body = apiRun(EXAMPLE_PROJECT, place, { mode: 'actual', year: 2024, file: null }, 'IP');

async function mint(e: ReturnType<typeof env>) {
  const r = await handle(new Request(`${ORIGIN}/api/v1/keys`, { method: 'POST', headers: { 'CF-Connecting-IP': '203.0.113.7' } }), e);
  expect(r.status).toBe(201);
  return ((await r.json()) as { key: string }).key;
}

const post = (path: string, key: string | null, payload: unknown) =>
  new Request(`${ORIGIN}${path}`, { method: 'POST', headers: { 'Content-Type': 'application/json', ...(key ? { Authorization: `Bearer ${key}` } : {}) }, body: JSON.stringify(payload) });

describe('the API (PLAN §8)', () => {
  it('publishes the schema and the building types without a key', async () => {
    const e = env();
    const s = await handle(new Request(`${ORIGIN}/api/v1/schema`), e);
    expect(s.status).toBe(200);
    expect(((await s.json()) as { title: string }).title).toMatch(/POST \/api\/v1\/profiles/);
    const t = await handle(new Request(`${ORIGIN}/api/v1/building-types?units=SI`), e);
    expect(((await t.json()) as { types: unknown[] }).types).toHaveLength(15);
  });

  it('refuses a run without a key, and an unknown key', async () => {
    const e = env();
    expect((await handle(post('/api/v1/profiles', null, body), e)).status).toBe(401);
    expect((await handle(post('/api/v1/profiles', 'tdp_' + 'a'.repeat(32), body), e)).status).toBe(401);
  });

  it('runs a batch as one long CSV with run_id, gzipped on the wire', async () => {
    const e = env();
    const key = await mint(e);
    const { fetcher } = openMeteo();
    const r = await handle(post('/api/v1/profiles', key, body), e, { fetcher });
    expect(r.status).toBe(200);
    expect(r.headers.get('Content-Type')).toMatch(/text\/csv/);
    expect(r.headers.get('Content-Encoding')).toBe('gzip');
    expect(r.headers.get('X-RateLimit-Remaining')).toBe('99');
    const text = await r.text();
    expect(text).toMatch(/^run_id,hour,timestamp,dry_bulb_F,/m);
    expect(text.split('\n').filter((l) => l.startsWith('run-1,'))).toHaveLength(8760);
  });

  it('counts 100 requests a key a day, then answers 429 with the reset', async () => {
    const e = env();
    const key = await mint(e);
    const bad = { runs: [{ site: 'x', mix: { castle: 100 } }] }; // cheap: refused before any weather
    for (let k = 0; k < 100; k++) await handle(post('/api/v1/profiles', key, bad), e);
    const r = await handle(post('/api/v1/profiles', key, bad), e);
    expect(r.status).toBe(429);
    expect(r.headers.get('Retry-After')).toMatch(/^\d+$/);
    expect(((await r.json()) as { resetAt: string }).resetAt).toMatch(/T00:00:00.000Z$/);
    const u = await handle(new Request(`${ORIGIN}/api/v1/usage`, { headers: { Authorization: `Bearer ${key}` } }), e);
    expect(await u.json()).toMatchObject({ used: 100, limit: 100 });
  });

  it('mints at most five keys a day from one address', async () => {
    const e = env();
    for (let k = 0; k < 5; k++) await mint(e);
    const r = await handle(new Request(`${ORIGIN}/api/v1/keys`, { method: 'POST', headers: { 'CF-Connecting-IP': '203.0.113.7' } }), e);
    expect(r.status).toBe(429);
  });

  it('reports a batch where nothing could run, and a body it cannot read', async () => {
    const e = env();
    const key = await mint(e);
    const r = await handle(post('/api/v1/profiles', key, { runs: [{ site: 'x', mix: { hotel: 50 } }] }), e);
    expect(r.status).toBe(422);
    expect(((await r.json()) as { errors: { message: string }[] }).errors[0]!.message).toMatch(/adds to 50%/);
    const bad = await handle(new Request(`${ORIGIN}/api/v1/profiles`, { method: 'POST', headers: { Authorization: `Bearer ${key}` }, body: '{nope' }), e);
    expect(bad.status).toBe(400);
  });

  it('keeps the internal run route closed without its secret', async () => {
    const e = env({ RUN_TOKEN: 'secret' });
    expect((await handle(post('/api/v1/_run', null, {}), e)).status).toBe(404);
  });

  it('fans each run out to its own invocation when the binding and the secret are there', async () => {
    let calls = 0;
    const e = env({ RUN_TOKEN: 'secret' });
    const { fetcher } = openMeteo();
    e.SELF = {
      fetch: async (input, init) => {
        calls++;
        return handle(new Request(input as string, init), e, { fetcher });
      },
    };
    const key = await mint(e);
    const r = await handle(post('/api/v1/profiles?format=zip', key, { ...body, runs: [body.runs[0], { ...body.runs[0], id: 'two' }] }), e, { fetcher });
    expect(r.status).toBe(200);
    expect(calls).toBe(2);
    const files = unzip(new Uint8Array(await r.arrayBuffer()));
    expect(files.map((f) => f.name)).toEqual(['run-1.csv', 'two.csv', 'summary.csv', 'errors.csv']);
    expect(files[0]!.text).toBe(files[1]!.text);
  });
});

describe('the MCP server (/mcp)', () => {
  const rpc = (key: string | null, method: string, params: unknown = {}, id: number | null = 1) => post('/mcp', key, { jsonrpc: '2.0', ...(id === null ? {} : { id }), method, params });

  it('initializes, lists three tools and acknowledges a notification', async () => {
    const e = env();
    const init = (await (await handle(rpc(null, 'initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 't', version: '1' } }), e)).json()) as { result: { protocolVersion: string; serverInfo: { name: string } } };
    expect(init.result.protocolVersion).toBe('2025-06-18');
    expect((await handle(rpc(null, 'notifications/initialized', {}, null), e)).status).toBe(202);
    const list = (await (await handle(rpc(null, 'tools/list'), e)).json()) as { result: { tools: { name: string }[] } };
    expect(list.result.tools.map((t) => t.name)).toEqual(['generate_profiles', 'list_building_types', 'get_input_schema']);
    expect((await handle(new Request(`${ORIGIN}/mcp`), e)).status).toBe(405);
  });

  it('returns the CSV inline as a text/csv resource, with a summary, and needs a key for it', async () => {
    const e = env();
    const { fetcher } = openMeteo();
    const none = (await (await handle(rpc(null, 'tools/call', { name: 'generate_profiles', arguments: body }), e)).json()) as { result: { isError: boolean } };
    expect(none.result.isError).toBe(true);
    const key = await mint(e);
    const r = (await (await handle(rpc(key, 'tools/call', { name: 'generate_profiles', arguments: body }), e, { fetcher })).json()) as {
      result: { content: ({ type: 'text'; text: string } | { type: 'resource'; resource: { mimeType: string; text: string } })[] };
    };
    const [summary, csv] = r.result.content;
    expect(summary?.type === 'text' && summary.text).toMatch(/run-1: .*zone 5A.*Design-day heating 2,9\d\d kBtu\/h/);
    expect(csv?.type === 'resource' && csv.resource.mimeType).toBe('text/csv');
    expect(csv?.type === 'resource' && csv.resource.text.split('\n').filter((l) => l.startsWith('run-1,'))).toHaveLength(8760);
  });

  it('answers an unknown method and a parse error by the book', async () => {
    const e = env();
    expect(((await (await handle(rpc(null, 'nope'), e)).json()) as { error: { code: number } }).error.code).toBe(-32601);
    const r = await handle(new Request(`${ORIGIN}/mcp`, { method: 'POST', body: '{' }), e);
    expect(((await r.json()) as { error: { code: number } }).error.code).toBe(-32700);
  });
});
