import { describe, expect, it } from 'vitest';

import { apiRun, fromRunValue } from '../src/io/apiRun';
import { emptyProject, EXAMPLE_PROJECT } from '../src/model/project';

const place = { label: 'Boston, Massachusetts, United States', latitude: 42.35843, longitude: -71.05977, kind: 'geocoded' as const, county: null };

describe('copy as API run (PLAN §8)', () => {
  it('writes the plan’s request shape, values in the units on screen', () => {
    const r = apiRun(EXAMPLE_PROJECT, place, { mode: 'current', year: null, file: null }, 'IP');
    expect(r.units).toBe('IP');
    expect(r.weather).toBe('current');
    const run = r.runs[0]!;
    expect(run['mix']).toEqual({ 'office-large': 100 });
    expect(run['gfa']).toBeCloseTo(250_000, 6); // authored in ft² (R7); the copy is full precision
    expect(run['wwr']).toBe(0.4);
    expect(run['form_factor']).toBe(0.62);
    expect(run['lat']).toBe(42.35843);
    expect(fromRunValue('uValue', (run['envelope'] as Record<string, number>)['u_wall']!, 'IP')).toBeCloseTo(0.36, 5);
    expect(run['gains']).toEqual({ 'office-large': { latent_per_person: expect.closeTo(187.66, 1) } });
  });

  it('round-trips through SI the other way', () => {
    const r = apiRun(EXAMPLE_PROJECT, place, { mode: 'actual', year: 2024, file: null }, 'SI');
    expect(r.runs[0]!['gfa']).toBe(23_225.76);
    expect(r.weather).toEqual({ year: 2024 });
  });

  it('leaves out what the page has not been given, rather than inventing it', () => {
    const r = apiRun(emptyProject(), null, { mode: 'current', year: null, file: null }, 'IP');
    const run = r.runs[0]!;
    expect(run).not.toHaveProperty('gfa');
    expect(run['envelope']).not.toHaveProperty('u_wall');
    expect(run).not.toHaveProperty('site');
  });
});
