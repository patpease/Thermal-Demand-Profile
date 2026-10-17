/**
 * API keys and the daily count (PLAN §8): free, one click on the API page,
 * shown ONCE, stored only as a SHA-256 hash; 100 requests per key per day,
 * reset at 00:00 UTC; over the limit is a 429 with the reset time.
 *
 * The count lives in a SQLite-backed Durable Object, one per key, named by
 * the key's hash — so a key is valid exactly when its object was created,
 * and no list of keys exists anywhere to leak. (The plan put the hashes in
 * KV; a Durable Object per key holds the hash and the count together and
 * needs no namespace created by hand before a deploy.) The same object type
 * counts key creation per IP address, to keep a script from minting keys.
 *
 * Pure logic over a storage interface; worker/handler.ts wraps it.
 */
export const REQUESTS_PER_DAY = 100;
export const KEYS_PER_IP_PER_DAY = 5;
export const KEY_PREFIX = 'tdp_';

export interface Storage {
  get<T = unknown>(key: string): Promise<T | undefined>;
  put(key: string, value: unknown): Promise<void>;
}

export interface Usage {
  readonly used: number;
  readonly limit: number;
  /** ISO time of the next reset, 00:00 UTC. */
  readonly resetAt: string;
}

export type UseResult = ({ readonly ok: true } & Usage) | ({ readonly ok: false; readonly reason: 'unknown-key' | 'over-limit' } & Usage);

export const utcDay = (now: Date) => now.toISOString().slice(0, 10);
export const nextReset = (now: Date) => new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 1)).toISOString();

/** 32 random characters after the prefix: 160 bits from a 32-letter alphabet. */
export function generateKey(random: (n: number) => Uint8Array = (n) => crypto.getRandomValues(new Uint8Array(n))): string {
  const alphabet = 'abcdefghijkmnpqrstuvwxyz23456789';
  return KEY_PREFIX + Array.from(random(32), (b) => alphabet[b & 31]).join('');
}

export async function hashKey(key: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(key));
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
}

export const looksLikeKey = (s: string | null | undefined): s is string => !!s && /^tdp_[a-z2-9]{32}$/.test(s);

/** The key named in a request: `Authorization: Bearer tdp_…`, or `X-API-Key`. */
export function keyFrom(headers: Headers): string | null {
  const auth = headers.get('Authorization');
  const bearer = auth && /^Bearer\s+(\S+)$/i.exec(auth)?.[1];
  const k = bearer || headers.get('X-API-Key');
  return looksLikeKey(k) ? k : null;
}

interface Ledger {
  created?: string;
  day?: string;
  count?: number;
}

/** The per-key object's three operations. */
export const ledger = {
  async create(s: Storage, now: Date): Promise<void> {
    await s.put('ledger', { created: now.toISOString(), day: utcDay(now), count: 0 } satisfies Ledger);
  },
  async usage(s: Storage, now: Date, limit: number): Promise<Usage & { exists: boolean }> {
    const l = (await s.get<Ledger>('ledger')) ?? {};
    const used = l.day === utcDay(now) ? (l.count ?? 0) : 0;
    return { exists: !!l.created, used, limit, resetAt: nextReset(now) };
  },
  /** Count one use. `requireCreated` is false for the per-IP creation counter, which has no key behind it. */
  async use(s: Storage, now: Date, limit: number, requireCreated = true): Promise<UseResult> {
    const l = (await s.get<Ledger>('ledger')) ?? {};
    const today = utcDay(now);
    const used = l.day === today ? (l.count ?? 0) : 0;
    const base = { limit, resetAt: nextReset(now) };
    if (requireCreated && !l.created) return { ok: false, reason: 'unknown-key', used: 0, ...base };
    if (used >= limit) return { ok: false, reason: 'over-limit', used, ...base };
    await s.put('ledger', { ...l, day: today, count: used + 1 } satisfies Ledger);
    return { ok: true, used: used + 1, ...base };
  },
};
