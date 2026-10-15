/**
 * Everything the Worker decides, as a plain function a test can call.
 *
 * `index.ts` is the adapter Cloudflare loads; this is the judgement. Phase 00
 * serves the assets with the security headers and answers every /api/* path
 * with a real 404. The weather relay (phase 05) and the API and MCP routes
 * (phase 08b) are added here.
 */

export interface Env {
  ASSETS: { fetch: (request: Request) => Promise<Response> };
}

/**
 * The policy. The only third-party origins are Cloudflare's Web Analytics
 * beacon, which Cloudflare injects into the response itself: blocking it does
 * not disable analytics, it makes them report nothing while logging a CSP
 * error on every page view (Heat Balance Studio's finding). Weather reaches the
 * browser through /api/*, so no weather origin is in connect-src.
 *
 * `style-src` has NO 'unsafe-inline'. React sets styles through the CSSOM,
 * which CSP does not govern; a literal style="…" in emitted markup would be
 * blocked, so exports write presentation attributes. `worker-src 'self'` is
 * for the engine's Web Worker, which Vite emits as a same-origin file.
 */
export const HEADERS: Readonly<Record<string, string>> = {
  'Content-Security-Policy': [
    "default-src 'self'",
    "script-src 'self' https://static.cloudflareinsights.com",
    "style-src 'self'",
    "img-src 'self' data: blob:",
    "font-src 'self'",
    "connect-src 'self' https://cloudflareinsights.com",
    "worker-src 'self'",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'none'",
    "frame-ancestors 'none'",
    'upgrade-insecure-requests',
  ].join('; '),
  'Strict-Transport-Security': 'max-age=31536000; includeSubDomains',
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'X-Frame-Options': 'DENY',
  'Cross-Origin-Opener-Policy': 'same-origin',
  'Permissions-Policy':
    'accelerometer=(), camera=(), geolocation=(), gyroscope=(), magnetometer=(), microphone=(), payment=(), usb=()',
};

function json(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8', ...HEADERS, 'Cache-Control': 'no-store' },
  });
}

export async function handle(request: Request, env: Env): Promise<Response> {
  const url = new URL(request.url);

  // Any /api/* path not yet routed must 404 rather than fall through to the
  // shell — a 200 text/html here is how an undeployed relay hides.
  if (url.pathname.startsWith('/api/') || url.pathname === '/mcp') {
    return json(404, { message: 'Not found.' });
  }

  const response = await env.ASSETS.fetch(request);
  const headers = new Headers(response.headers);
  for (const [key, value] of Object.entries(HEADERS)) headers.set(key, value);

  // A FAILURE MUST NEVER INHERIT THE IMMUTABLE CACHE RULE. public/_headers
  // matches on the path, not the outcome, so a 404 under /assets/ would be
  // stamped "immutable" for a year. It took Heat Balance Studio down once.
  if (!response.ok) headers.set('Cache-Control', 'no-store');

  return new Response(response.body, { status: response.status, statusText: response.statusText, headers });
}
