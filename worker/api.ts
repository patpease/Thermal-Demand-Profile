/**
 * The API and MCP routes (phase 08b, PLAN §8). Judgement only: the parsing,
 * running and formatting are src/api/; the relay is src/climate/; this file
 * decides who may ask, how often, and how the answer is sent.
 *
 * One run per invocation: the request handler fetches the weather, then hands
 * each run to its own invocation of this Worker through the SELF service
 * binding (each gets its own CPU allowance) and only concatenates. Without
 * the binding — tests, a local run — the runs execute here.
 */
import { parseEpw } from '@peasestudio/weather';
import type { EpwFile } from '@peasestudio/weather';

import { KEYS_PER_IP_PER_DAY, REQUESTS_PER_DAY, generateKey, hashKey, keyFrom } from '../src/api/keys';
import type { UseResult } from '../src/api/keys';
import { handleMcp } from '../src/api/mcp';
import { longTable, zipBatch } from '../src/api/output';
import { parseRequest, RequestError } from '../src/api/request';
import { execute, runBatch } from '../src/api/runner';
import type { Executed, Job } from '../src/api/runner';
import { buildingTypes, inputSchema } from '../src/api/schema';
import type { GetJson } from '../src/climate/client';
import type { UnitSystem } from '../src/model/units';

export const API_PATHS = {
  profiles: '/api/v1/profiles',
  schema: '/api/v1/schema',
  buildingTypes: '/api/v1/building-types',
  keys: '/api/v1/keys',
  usage: '/api/v1/usage',
  run: '/api/v1/_run',
  mcp: '/mcp',
} as const;

export interface ApiEnv {
  /** The per-key and per-IP daily counters. */
  KEYS?: DurableObjectNamespace;
  /** This Worker, for one invocation per run. */
  SELF?: { fetch: (input: Request | string, init?: RequestInit) => Promise<Response> };
  /** Shared secret on the internal run route; without it the route does not exist. */
  RUN_TOKEN?: string;
}

/** Upstream weather fetches one request may cause: the free plan allows 50 subrequests, and the runs take up to 10. */
export const WEATHER_FETCH_BUDGET = 38;
/** An attached EPW larger than this is refused (a year is ~1.6 MB). */
export const MAX_EPW_BYTES = 5_000_000;

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'Authorization, Content-Type, X-API-Key, Mcp-Session-Id, Mcp-Protocol-Version',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Expose-Headers': 'X-RateLimit-Limit, X-RateLimit-Remaining, X-RateLimit-Reset, Retry-After, X-Run-Mode',
} as const;

export interface ApiContext {
  readonly headers: Readonly<Record<string, string>>;
  /** The relay, reached in-process (edge-cached), as the browser reaches it over HTTP. */
  readonly relay: GetJson;
  /** Upstream fetches made so far by this request. */
  readonly fetches: () => number;
  readonly now?: Date;
}

const reply = (ctx: ApiContext, status: number, body: unknown, extra: Record<string, string> = {}) =>
  new Response(JSON.stringify(body, null, 2), { status, headers: { 'Content-Type': 'application/json; charset=utf-8', ...ctx.headers, ...CORS, 'Cache-Control': 'no-store', ...extra } });

const limitHeaders = (u: { used: number; limit: number; resetAt: string }) => ({
  'X-RateLimit-Limit': String(u.limit),
  'X-RateLimit-Remaining': String(Math.max(0, u.limit - u.used)),
  'X-RateLimit-Reset': u.resetAt,
});

async function counter(env: ApiEnv, name: string, op: 'create' | 'use' | 'count' | 'usage', limit: number): Promise<UseResult & { exists?: boolean }> {
  if (!env.KEYS) throw new Error('No key store is bound (KEYS).');
  const stub = env.KEYS.get(env.KEYS.idFromName(name));
  const r = await stub.fetch(`https://keys.invalid/${op}?limit=${limit}`, { method: 'POST' });
  return (await r.json()) as UseResult & { exists?: boolean };
}

/** Admit one counted request, or the response that refuses it. */
async function admit(request: Request, env: ApiEnv, ctx: ApiContext): Promise<{ ok: true; headers: Record<string, string> } | { ok: false; response: Response }> {
  const key = keyFrom(request.headers);
  if (!key) {
    return { ok: false, response: reply(ctx, 401, { message: 'This route needs an API key: Authorization: Bearer tdp_… . Get one, free, on the API page.' }) };
  }
  const used = await counter(env, await hashKey(key), 'use', REQUESTS_PER_DAY);
  if (!used.ok && used.reason === 'unknown-key') return { ok: false, response: reply(ctx, 401, { message: 'That API key is not known. Keys are shown once; get a new one on the API page.' }) };
  if (!used.ok) {
    const retry = Math.max(1, Math.ceil((Date.parse(used.resetAt) - (ctx.now ?? new Date()).getTime()) / 1000));
    return {
      ok: false,
      response: reply(ctx, 429, { message: `This key has made its ${used.limit} requests for today. The count resets at ${used.resetAt} (00:00 UTC).`, resetAt: used.resetAt }, { ...limitHeaders(used), 'Retry-After': String(retry) }),
    };
  }
  return { ok: true, headers: limitHeaders(used) };
}

/** The request body: JSON, or multipart with a `request` JSON field and an `epw` file. */
async function readBody(request: Request): Promise<{ body: unknown; epw: EpwFile | null }> {
  const type = request.headers.get('Content-Type') ?? '';
  if (type.startsWith('multipart/form-data')) {
    const form = await request.formData();
    const text = form.get('request');
    if (typeof text !== 'string') throw new RequestError('A multipart request carries the JSON body in a field named "request".');
    const file = form.get('epw');
    let epw: EpwFile | null = null;
    if (file && typeof file !== 'string') {
      if (file.size > MAX_EPW_BYTES) throw new RequestError('The EPW is larger than any one-year file.');
      // Read in memory, never stored (PLAN §8).
      epw = parseEpw(await file.text(), { source: 'upload' });
    }
    return { body: JSON.parse(text), epw };
  }
  return { body: await request.json(), epw: null };
}

function fanOut(env: ApiEnv): ((job: Job) => Promise<Executed>) | undefined {
  if (!env.SELF || !env.RUN_TOKEN) return undefined;
  const self = env.SELF;
  const token = env.RUN_TOKEN;
  return async (job) => {
    const r = await self.fetch(`https://internal.invalid${API_PATHS.run}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Run-Token': token },
      body: JSON.stringify(job),
    });
    if (!r.ok) throw new Error(`The run could not be computed (${r.status}).`);
    return (await r.json()) as Executed;
  };
}

/** Run a parsed batch. Shared by the REST route and the MCP tool. */
export async function runRequest(body: unknown, epw: EpwFile | null, env: ApiEnv, ctx: ApiContext, components: boolean) {
  const parsed = parseRequest(body);
  const fanned = fanOut(env);
  return {
    parsed,
    batch: await runBatch(parsed, {
      getJson: async (path) => {
        if (ctx.fetches() >= WEATHER_FETCH_BUDGET) throw new Error('This request needs more weather than one request may fetch. Send fewer distinct sites, or repeat it: answers are cached.');
        return ctx.relay(path);
      },
      countyZones: async () => (await import('../src/model/generated/countyZones')).COUNTY_ZONES,
      epw,
      components,
      ...(fanned ? { execute: fanned } : {}),
    }),
  };
}

export async function handleApi(request: Request, env: ApiEnv, ctx: ApiContext): Promise<Response | null> {
  const url = new URL(request.url);
  const path = url.pathname;
  if (!(Object.values(API_PATHS) as string[]).includes(path)) return null;
  if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: { ...CORS, 'Access-Control-Max-Age': '86400' } });
  const units: UnitSystem = url.searchParams.get('units') === 'SI' ? 'SI' : 'IP';

  try {
    switch (path) {
      case API_PATHS.schema:
        return request.method === 'GET' ? reply(ctx, 200, inputSchema(units)) : reply(ctx, 405, { message: 'Use GET.' });
      case API_PATHS.buildingTypes:
        return request.method === 'GET' ? reply(ctx, 200, { units, types: buildingTypes(units) }) : reply(ctx, 405, { message: 'Use GET.' });

      case API_PATHS.keys: {
        if (request.method !== 'POST') return reply(ctx, 405, { message: 'Use POST.' });
        const ip = request.headers.get('CF-Connecting-IP') ?? 'unknown';
        const minted = await counter(env, `ip:${ip}`, 'count', KEYS_PER_IP_PER_DAY);
        if (!minted.ok) return reply(ctx, 429, { message: `At most ${KEYS_PER_IP_PER_DAY} new keys a day from one address. Try again after ${minted.resetAt}.`, resetAt: minted.resetAt });
        const key = generateKey();
        await counter(env, await hashKey(key), 'create', REQUESTS_PER_DAY);
        return reply(ctx, 201, { key, limit: REQUESTS_PER_DAY, note: 'Shown once: only its hash is kept. Send it as Authorization: Bearer <key>.' });
      }

      case API_PATHS.usage: {
        const key = keyFrom(request.headers);
        if (!key) return reply(ctx, 401, { message: 'Send the key as Authorization: Bearer tdp_… .' });
        const u = await counter(env, await hashKey(key), 'usage', REQUESTS_PER_DAY);
        if (!u.exists) return reply(ctx, 401, { message: 'That API key is not known.' });
        return reply(ctx, 200, { used: u.used, limit: u.limit, resetAt: u.resetAt }, limitHeaders(u));
      }

      case API_PATHS.run: {
        // Internal: one run's CPU, reached only through the service binding with the shared secret.
        if (request.method !== 'POST' || !env.RUN_TOKEN || request.headers.get('X-Run-Token') !== env.RUN_TOKEN) return reply(ctx, 404, { message: 'Not found.' });
        return reply(ctx, 200, execute((await request.json()) as Job));
      }

      case API_PATHS.profiles: {
        if (request.method !== 'POST') return reply(ctx, 405, { message: 'Use POST with a JSON body; GET /api/v1/schema describes it.' });
        const admitted = await admit(request, env, ctx);
        if (!admitted.ok) return admitted.response;
        const { body, epw } = await readBody(request);
        const { batch } = await runRequest(body, epw, env, ctx, url.searchParams.get('components') === '1');
        // Which way the runs went: their own invocations (service binding), or this one.
        admitted.headers['X-Run-Mode'] = env.SELF && env.RUN_TOKEN ? 'fan-out' : 'in-process';
        if (batch.runs.length === 0) return reply(ctx, 422, { message: 'No run could be computed.', errors: batch.errors }, admitted.headers);
        if (url.searchParams.get('format') === 'zip') {
          return new Response(zipBatch(batch), {
            status: 200,
            headers: { 'Content-Type': 'application/zip', 'Content-Disposition': 'attachment; filename="thermal-demand-profiles.zip"', ...ctx.headers, ...CORS, ...admitted.headers, 'Cache-Control': 'no-store' },
          });
        }
        // Gzipped on the wire: the runtime encodes a body whose Content-Encoding is set (PLAN §8).
        return new Response(longTable(batch), {
          status: 200,
          headers: { 'Content-Type': 'text/csv; charset=utf-8', 'Content-Encoding': 'gzip', ...ctx.headers, ...CORS, ...admitted.headers, 'Cache-Control': 'no-store' },
        });
      }

      case API_PATHS.mcp:
        return await handleMcp(request, {
          admit: async () => {
            const a = await admit(request, env, ctx);
            return a.ok ? null : a.response;
          },
          run: (args) => runRequest(args, null, env, ctx, false),
          reply: (status, body, extra) => reply(ctx, status, body, extra),
        });
    }
  } catch (e) {
    if (e instanceof RequestError) return reply(ctx, 400, { message: e.message });
    if (e instanceof SyntaxError) return reply(ctx, 400, { message: 'The body is not valid JSON.' });
    throw e;
  }
  return null;
}
