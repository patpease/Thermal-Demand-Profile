/**
 * Everything the Worker decides, as a plain function a test can call.
 *
 * `index.ts` is the adapter Cloudflare loads; this is the judgement. It routes
 * /api/* to the relay (`src/climate/relay.ts`), holds the ONE function in this
 * runtime that can reach the network for it (pinned to an exact host list), puts
 * the security headers on everything, and caches successes at the edge. Feedback
 * reaches api.github.com and nothing else, in `src/feedback/feedback.ts`. The API
 * and MCP routes (phase 08b) are `api.ts`; they reach the relay in-process,
 * through the same cache and the same pinned fetch.
 */
import { isAllowedHost } from '@peasestudio/weather';

import { FEEDBACK_TOOL } from '../src/config/feedback';
import { FEEDBACK_PATH, handleFeedback } from '../src/feedback/feedback';
import type { FeedbackEnv } from '../src/feedback/feedback';
import { geocodeCacheKey, geocodeQuery, handleGeocode, handleWeather, isRelayResult, parseWeatherRequest, PATHS, weatherCacheKey } from '../src/climate/relay';
import type { Fetcher, RelayResult } from '../src/climate/relay';
import { handleApi } from './api';
import type { ApiEnv } from './api';

export interface Env extends ApiEnv, FeedbackEnv {
  ASSETS: { fetch: (request: Request) => Promise<Response> };
}

/** The Workers edge cache, when there is one (not in tests). */
export interface EdgeCache {
  match(request: Request): Promise<Response | undefined>;
  put(request: Request, response: Response): Promise<void>;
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

const USER_AGENT = 'thermal-demand-profile-studio (https://github.com/patpease/Thermal-Demand-Profile)';

/**
 * The only code the relay can reach the network through. Exact hosts over
 * https only: a relay that fetches whatever it is handed is an open proxy on
 * our own domain.
 */
export const pinnedFetch: Fetcher = async (url) => {
  const target = new URL(url);
  if (target.protocol !== 'https:' || !isAllowedHost(target.hostname)) throw new Error(`Refusing to fetch ${target.hostname}`);
  return fetch(target.toString(), { headers: { Accept: 'application/json', 'User-Agent': USER_AGENT } });
};

function json(result: RelayResult): Response {
  return new Response(JSON.stringify(result.body), {
    status: result.status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      ...HEADERS,
      'Cache-Control': result.status === 200 && result.cacheSeconds ? `public, max-age=${Math.min(result.cacheSeconds, 86400)}` : 'no-store',
    },
  });
}

async function cached(cache: EdgeCache | null, key: string | null, run: () => Promise<RelayResult>, waitUntil: (p: Promise<unknown>) => void): Promise<Response> {
  const request = key ? new Request(`https://cache.invalid/${encodeURIComponent(key)}`) : null;
  if (cache && request) {
    const hit = await cache.match(request);
    if (hit) return hit;
  }
  const result = await run();
  const response = json(result);
  if (cache && request && result.status === 200 && result.cacheSeconds) {
    // The edge keeps it for the relay's own period, not the browser's day.
    const stored = response.clone();
    const headers = new Headers(stored.headers);
    headers.set('Cache-Control', `public, max-age=${result.cacheSeconds}`);
    waitUntil(cache.put(request, new Response(stored.body, { status: 200, headers })));
  }
  return response;
}

export async function handle(
  request: Request,
  env: Env,
  options: { fetcher?: Fetcher; cache?: EdgeCache | null; waitUntil?: (p: Promise<unknown>) => void } = {},
): Promise<Response> {
  const url = new URL(request.url);
  const fetcher = options.fetcher ?? pinnedFetch;
  const cache = options.cache ?? null;
  const waitUntil = options.waitUntil ?? (() => {});

  if (url.pathname === FEEDBACK_PATH) return json(await handleFeedback(request, env, FEEDBACK_TOOL));

  if (url.pathname.startsWith('/api/v1/') || url.pathname === '/mcp') {
    // The relay as the browser reaches it, but in-process: edge-cached, and
    // every upstream fetch counted against the request's subrequest budget.
    let fetches = 0;
    const counted: Fetcher = (u) => {
      fetches++;
      return fetcher(u);
    };
    const relay = async (path: string) => {
      const r = await handle(new Request(`https://relay.invalid${path}`), env, { fetcher: counted, cache, waitUntil });
      const body = (await r.json()) as { message?: string };
      if (!r.ok) throw new Error(body.message ?? `The weather relay answered ${r.status}.`);
      return body;
    };
    const api = await handleApi(request, env, { headers: HEADERS, relay, fetches: () => fetches });
    if (api) return api;
  }

  if (url.pathname.startsWith('/api/') || url.pathname === '/mcp') {
    const p = url.searchParams;
    switch (url.pathname) {
      case PATHS.geocode: {
        if (request.method !== 'GET') return json({ status: 405, body: { message: 'Use GET.' } });
        const q = geocodeQuery(p);
        return cached(cache, isRelayResult(q) ? null : geocodeCacheKey(q), () => handleGeocode(p, fetcher), waitUntil);
      }
      case PATHS.weather: {
        if (request.method !== 'GET') return json({ status: 405, body: { message: 'Use GET.' } });
        const parsed = parseWeatherRequest(p);
        return cached(cache, isRelayResult(parsed) ? null : weatherCacheKey(parsed), () => handleWeather(p, fetcher), waitUntil);
      }
      default:
        // Any other path must 404 rather than fall through to the shell — a
        // 200 text/html here is how an undeployed route hides.
        return json({ status: 404, body: { message: 'Not found.' } });
    }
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
