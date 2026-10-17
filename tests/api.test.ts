import { describe, expect, it } from 'vitest';

import { longTable, zipBatch } from '../src/api/output';
import { parseRequest, RequestError } from '../src/api/request';
import { runBatch } from '../src/api/runner';
import { buildingTypes, inputSchema } from '../src/api/schema';
import { unzip } from '../src/api/zip';
import type { GetJson } from '../src/climate/client';
import { apiRun } from '../src/io/apiRun';
import { COUNTY_ZONES } from '../src/model/generated/countyZones';
import { EXAMPLE_PROJECT, resolveProject } from '../src/model/project';
import { boston2024 } from './helpers/fixtures';

const BOSTON = { label: 'Boston, Massachusetts, United States', name: 'Boston', admin1: 'Massachusetts', admin2: 'Suffolk', country: 'United States', countryCode: 'US', latitude: 42.35843, longitude: -71.05977, elevation: 38, timeZone: 'America/New_York' };

/** The relay, faked: Boston for any name, the fixture year for any year. Counts calls. */
function relay() {
  const calls: string[] = [];
  const getJson: GetJson = async (path) => {
    calls.push(path);
    if (path.startsWith('/api/geocode')) return { matches: [BOSTON, { ...BOSTON, admin1: 'Georgia', admin2: 'Thomas', label: 'Boston, Georgia, United States' }], attribution: '' };
    if (path.startsWith('/api/weather')) return { year: boston2024(), attribution: '' };
    throw new Error(`unexpected ${path}`);
  };
  return { calls, getJson };
}

const page = apiRun(EXAMPLE_PROJECT, { label: BOSTON.label, latitude: BOSTON.latitude, longitude: BOSTON.longitude, kind: 'geocoded', county: null }, { mode: 'actual', year: 2024, file: null }, 'IP');

describe('the API request (PLAN §8)', () => {
  it('reads "copy this page as an API run" back to the same building, in either unit system', () => {
    for (const units of ['IP', 'SI'] as const) {
      const body = apiRun(EXAMPLE_PROJECT, null, { mode: 'actual', year: 2024, file: null }, units);
      const run = { ...body.runs[0], lat: 42.36, lon: -71.06 };
      const parsed = parseRequest({ ...body, runs: [run] });
      expect(parsed.errors).toEqual([]);
      const a = resolveProject(parsed.runs[0]!.project).input!;
      const b = resolveProject(EXAMPLE_PROJECT).input!;
      expect(a.geometry.gfa).toBeCloseTo(b.geometry.gfa, 1);
      expect(a.envelope.uWall).toBeCloseTo(b.envelope.uWall, 6);
      expect(a.mix[0]!.occupancy.latentPerPerson).toBeCloseTo(55, 3);
    }
  });

  it('skips and reports a bad run; the rest still read', () => {
    const p = parseRequest({
      runs: [
        { id: 'a', site: 'Boston, MA', mix: { 'office-large': 80 } },
        { id: 'b', site: 'Boston, MA', mix: { castle: 100 } },
        { id: 'c', site: 'Boston, MA', mix: { hotel: 100 } },
      ],
    });
    expect(p.runs.map((r) => r.id)).toEqual(['c']);
    expect(p.errors.map((e) => e.id)).toEqual(['a', 'b']);
    expect(p.errors[0]!.message).toMatch(/adds to 80%/);
  });

  it('refuses a request it cannot read at all', () => {
    expect(() => parseRequest([])).toThrow(RequestError);
    expect(() => parseRequest({ units: 'metric', runs: [{}] })).toThrow(/units/);
    expect(() => parseRequest({ runs: Array.from({ length: 11 }, () => ({ site: 'x', mix: { hotel: 100 } })) })).toThrow(/At most 10/);
  });

  it('publishes a schema and the types from the same tables', () => {
    const s = inputSchema('IP') as { properties: { runs: { items: { properties: Record<string, unknown> } } } };
    expect(Object.keys(s.properties.runs.items.properties)).toEqual(expect.arrayContaining(['gfa', 'floor_to_floor', 'form_factor', 'envelope', 'gains']));
    const types = buildingTypes('IP');
    expect(types).toHaveLength(15);
    expect(types.find((t) => t.id === 'office-large')!.defaults.latent_per_person.value).toBe(200); // Ch. 18 Table 1, Btu/h
  });
});

describe('the batch runner', () => {
  it('runs the plan’s own example and says exactly what it lacks, inventing nothing', async () => {
    const plan = parseRequest({
      units: 'IP',
      weather: 'current',
      runs: [{ id: 'bos-office', site: 'Boston, MA', mix: { 'office-large': 80, 'retail-standalone': 15, restaurant: 5 }, gfa: 250000, storeys: 12, wwr: 0.4, form_factor: 0.62 }],
    });
    const { getJson } = relay();
    const b = await runBatch(plan, { getJson, countyZones: async () => COUNTY_ZONES, today: new Date(2026, 9, 16) });
    expect(b.runs).toHaveLength(0);
    expect(b.errors[0]!.message).toMatch(/Missing: floor_to_floor, envelope.u_wall, envelope.u_window, envelope.u_roof, envelope.u_ground, envelope.shgc/);
  });

  it('takes the county’s zone, reports the match, and fetches each site’s weather once', async () => {
    const { calls, getJson } = relay();
    const run = { ...page.runs[0] } as Record<string, unknown>;
    delete run['climate_zone'];
    delete run['lat'];
    delete run['lon'];
    const req = parseRequest({ ...page, runs: [{ ...run, id: 'one' }, { ...run, id: 'two' }] });
    const b = await runBatch(req, { getJson, countyZones: async () => COUNTY_ZONES });
    expect(b.errors).toEqual([]);
    expect(b.runs.map((r) => r.zone)).toEqual(['5A', '5A']);
    expect(b.runs[0]!.zoneBasis).toMatch(/county: Suffolk, Massachusetts/);
    expect(calls.filter((c) => c.startsWith('/api/weather'))).toHaveLength(1);
    expect(calls.filter((c) => c.startsWith('/api/geocode'))).toHaveLength(1);
    const table = longTable(b);
    expect(table).toMatch(/^# \[one\] site "Boston, Massachusetts, United States" matched Boston, Massachusetts, United States \(42\.36, -71\.06\); 1 other match/m);
    const rows = table.split('\n').filter((l) => /^(one|two),/.test(l));
    expect(rows).toHaveLength(2 * 8760);
    expect(table).toMatch(/^run_id,hour,timestamp,dry_bulb_F/m);
  });

  it('zips one CSV per run with summary.csv and errors.csv', async () => {
    const { getJson } = relay();
    const req = parseRequest({ ...page, runs: [page.runs[0], { id: 'bad', site: 'x', mix: { hotel: 100 } }] });
    const files = unzip(zipBatch(await runBatch(req, { getJson, countyZones: async () => COUNTY_ZONES })));
    expect(files.map((f) => f.name)).toEqual(['run-1.csv', 'summary.csv', 'errors.csv']);
    expect(files[2]!.text).toMatch(/^run_id,error\nbad,"Missing: /);
  });
});
