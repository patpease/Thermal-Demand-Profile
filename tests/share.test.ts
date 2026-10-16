import { describe, expect, it } from 'vitest';

import { decodeShare, encodeShare, readShare, SHARE_VERSION, shareUrl } from '../src/io/share';
import type { SharedState } from '../src/io/share';
import { emptyProject, EXAMPLE_PROJECT, resolveProject } from '../src/model/project';

const boston: SharedState = {
  project: EXAMPLE_PROJECT,
  place: { label: 'Boston, Massachusetts, United States', latitude: 42.35843, longitude: -71.05977, kind: 'geocoded', county: { state: 'Massachusetts', name: 'Suffolk' } },
  weather: { mode: 'current', year: null, file: null },
  units: 'IP',
};

const b64 = (o: unknown) => btoa(JSON.stringify(o)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

describe('share links (D8: inputs only)', () => {
  it('round-trips the example, place and weather choice exactly', () => {
    const back = decodeShare(encodeShare(boston));
    expect(back).toEqual(boston);
    expect(resolveProject(back!.project).input).toEqual(resolveProject(EXAMPLE_PROJECT).input);
  });

  it('keeps which values are still the example’s', () => {
    const edited = { ...boston, project: { ...EXAMPLE_PROJECT, example: EXAMPLE_PROJECT.example.filter((k) => k !== 'geometry.gfa') } };
    expect(decodeShare(encodeShare(edited))!.project.example).not.toContain('geometry.gfa');
  });

  it('stays well under 2,000 characters for a five-type mix with overrides', () => {
    const p = {
      ...EXAMPLE_PROJECT,
      mix: (['office-large', 'retail-standalone', 'restaurant', 'hotel', 'school-primary'] as const).map((id) => ({
        id,
        pct: 20,
        overrides: { latentPerPerson: 55.123456, lighting: 7.531, heatOccupied: 21.1111, coolSetback: 29.444 },
      })),
    };
    const url = shareUrl('https://thermaldemand.peasestudio.com/', { ...boston, project: p });
    expect(url.length).toBeLessThan(1500);
    expect(decodeShare(url.split('#s=')[1]!)!.project.mix[4]!.overrides.coolSetback).toBeCloseTo(29.444, 6);
  });

  it('carries a blank project, and a weather file by name only', () => {
    const s: SharedState = { project: emptyProject(), place: null, weather: { mode: 'file', year: null, file: 'USA_MA_Boston.epw' }, units: 'SI' };
    expect(decodeShare(encodeShare(s))).toEqual(s);
  });

  it('refuses a future version rather than half-reading it', () => {
    const raw = JSON.parse(atob(encodeShare(boston).replace(/-/g, '+').replace(/_/g, '/')));
    expect(decodeShare(b64({ ...raw, v: SHARE_VERSION + 1 }))).toBeNull();
  });

  it('returns null for anything malformed', () => {
    const raw = JSON.parse(atob(encodeShare(boston).replace(/-/g, '+').replace(/_/g, '/')));
    expect(decodeShare('not base64!')).toBeNull();
    expect(decodeShare(b64('just a string'))).toBeNull();
    expect(decodeShare(b64({ ...raw, z: '9Z' }))).toBeNull();
    expect(decodeShare(b64({ ...raw, m: [['castle', 100]] }))).toBeNull();
    expect(decodeShare(b64({ ...raw, m: [] }))).toBeNull();
    expect(decodeShare(b64({ ...raw, g: [1, 2, 3] }))).toBeNull();
    expect(decodeShare(b64({ ...raw, pl: ['x', 95, 0, 'g', null, null] }))).toBeNull();
    expect(decodeShare(b64({ ...raw, m: [['hotel', 100, [[99, 1]]]] }))).toBeNull();
  });

  it('reads only its own fragment', () => {
    expect(readShare(`#s=${encodeShare(boston)}`)).toEqual(boston);
    expect(readShare('#learn')).toBeNull();
    expect(readShare('')).toBeNull();
  });
});
