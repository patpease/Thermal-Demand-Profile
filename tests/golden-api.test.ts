import { describe, expect, it } from 'vitest';

import type { WeatherYear } from '@peasestudio/weather';

import { unzip } from '../src/api/zip';
import { compute } from '../src/engine/compute';
import { profileCsv } from '../src/engine/csv';
import { apiRun } from '../src/io/apiRun';
import { EXAMPLE_PROJECT, resolveProject, shortSite } from '../src/model/project';
import { handle } from '../worker/handler';
import { env, openMeteo } from './helpers/worker';

/**
 * Rule 13: the browser's export and the API's CSV for the same building are
 * the SAME BYTES. The browser path is the page's own: the relay's year, the
 * page's resolver, `profileCsv` with the page's site name. The API path is
 * "copy this page as an API run" posted to the Worker.
 */
describe('browser engine = Worker engine (rule 13)', () => {
  it('gives byte-identical CSV for the example building, in IP and SI', async () => {
    const place = { label: 'Boston, Massachusetts, United States', latitude: 42.35843, longitude: -71.05977, kind: 'geocoded' as const, county: null };
    const { fetcher } = openMeteo();
    const e = env();
    const weather = ((await (await handle(new Request(`https://x.example/api/weather?lat=42.36&lon=-71.06&year=2024`), e, { fetcher })).json()) as { year: WeatherYear }).year;
    const input = resolveProject(EXAMPLE_PROJECT).input!;
    const r = compute({ input, weather, zone: '5A', ddy: null, epw: null });
    const keyResponse = await handle(new Request('https://x.example/api/v1/keys', { method: 'POST' }), e);
    const { key } = (await keyResponse.json()) as { key: string };
    for (const units of ['IP', 'SI'] as const) {
      for (const components of [false, true]) {
        const browser = profileCsv(input, weather, r.profile, r.design, r.metrics, { units, components, site: shortSite(place.label) });
        const body = apiRun(EXAMPLE_PROJECT, place, { mode: 'actual', year: 2024, file: null }, units);
        const res = await handle(
          new Request(`https://x.example/api/v1/profiles?format=zip${components ? '&components=1' : ''}`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${key}` },
            body: JSON.stringify(body),
          }),
          e,
          { fetcher },
        );
        expect(res.status).toBe(200);
        const api = unzip(new Uint8Array(await res.arrayBuffer())).find((f) => f.name === 'run-1.csv')!.text;
        const a = api.split('\n');
        const b = browser.split('\n');
        const first = a.findIndex((l, i) => l !== b[i]);
        expect(first === -1 ? null : [first, a[first], b[first]]).toBeNull();
        expect(api).toBe(browser);
      }
    }
  }, 60_000);
});
