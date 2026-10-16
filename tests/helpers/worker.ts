/**
 * A Worker environment for tests: the Durable Object namespace in memory,
 * running the real `ApiKeyCounter`, and an Open-Meteo that answers from the
 * Boston fixture (geocoder and archive). Counts upstream fetches.
 */
import type { Fetcher } from '../../src/climate/relay';
import { ApiKeyCounter } from '../../worker/keyCounter';
import type { Env } from '../../worker/handler';
import { archiveFromYear } from './archive';
import { boston2024 } from './fixtures';

export function memoryKeys(): DurableObjectNamespace {
  const objects = new Map<string, ApiKeyCounter>();
  return {
    idFromName: (name: string) => ({ toString: () => name }),
    get: (id: DurableObjectId) => {
      const name = id.toString();
      if (!objects.has(name)) {
        const data = new Map<string, unknown>();
        const storage = {
          get: async <T,>(k: string) => data.get(k) as T | undefined,
          put: async (k: string, v: unknown) => void data.set(k, structuredClone(v)),
          delete: async (k: string) => data.delete(k),
        };
        objects.set(name, new ApiKeyCounter({ storage, blockConcurrencyWhile: (fn) => fn() } as DurableObjectState));
      }
      const o = objects.get(name)!;
      return { fetch: (input: Request | string, init?: RequestInit) => o.fetch(typeof input === 'string' ? new Request(input, init) : input) };
    },
  };
}

export function openMeteo() {
  const calls: string[] = [];
  const year = boston2024();
  const fetcher: Fetcher = async (url) => {
    calls.push(url);
    const u = new URL(url);
    if (u.hostname === 'geocoding-api.open-meteo.com') {
      const body = {
        results: [
          { name: 'Boston', admin1: 'Massachusetts', admin2: 'Suffolk', country: 'United States', country_code: 'US', latitude: 42.35843, longitude: -71.05977, elevation: 38, timezone: 'America/New_York' },
          { name: 'Boston', admin1: 'Georgia', admin2: 'Thomas', country: 'United States', country_code: 'US', latitude: 30.79, longitude: -83.79, elevation: 60, timezone: 'America/New_York' },
        ],
      };
      return { ok: true, status: 200, json: async () => body };
    }
    const y = Number(u.searchParams.get('start_date')!.slice(0, 4)) + 1;
    return { ok: true, status: 200, json: async () => archiveFromYear(year, y) };
  };
  return { calls, fetcher };
}

export const env = (extra: Partial<Env> = {}): Env => ({
  ASSETS: { fetch: async () => new Response('<html>', { status: 200 }) },
  KEYS: memoryKeys(),
  ...extra,
});
