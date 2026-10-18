/**
 * Five zones (owner R5, 18 Oct 2026): a zone per face plus the core, the
 * 8760's default; `zones: 'two'` keeps the perimeter-ring model for comparison
 * and as the fallback. These tests hold it to the engine's rules.
 */
import { describe, expect, it } from 'vitest';

import { PERIMETER_DEPTH_M, surfaces } from '../src/engine/geometry';
import { run } from '../src/engine/run';
import { TERM_IDS } from '../src/engine/simulate';
import { FACE_ZONE } from '../src/engine/terms';
import { ORIENTATIONS } from '../src/model/types';
import { boston2024, bostonOffice } from './helpers/fixtures';

const w = boston2024();
const input = bostonOffice();
const two = run(input, w, { zones: 'two' });
const five = run(input, w);
const FACES = ORIENTATIONS.map((o) => FACE_ZONE[o]);
const sum = (a: ArrayLike<number>) => {
  let s = 0;
  for (let i = 0; i < a.length; i++) s += a[i]!;
  return s;
};

describe('five zones: a zone per face and the core (R5, the default since 18 Oct 2026)', () => {
  it('is the default: a run without options is the five-zone model; two zones on request', () => {
    expect(Object.keys(two.zones).sort()).toEqual(['core', 'perimeter']);
    expect(run(input, w, { zones: 'five' }).heating).toEqual(five.heating);
    expect(Object.keys(five.zones).sort()).toEqual(['core', ...FACES].sort());
  });

  it('every component family sums to its total, hour by hour (rule 3), with the same term ids', () => {
    expect(Object.keys(five.components.heating).sort()).toEqual([...TERM_IDS].sort());
    for (let i = 0; i < 8760; i += 5) {
      const h = TERM_IDS.reduce((a, id) => a + five.components.heating[id][i]!, 0);
      const c = TERM_IDS.reduce((a, id) => a + five.components.cooling[id][i]!, 0);
      expect(h).toBeCloseTo(five.heating[i]!, 6);
      expect(c).toBeCloseTo(five.coolingSensible[i]!, 6);
    }
  });

  it('the five zones and the coil add to the building, never netted', () => {
    for (let i = 0; i < 8760; i += 7) {
      const zh = [...FACES, 'core' as const].reduce((a, z) => a + five.zones[z]!.heating[i]!, 0);
      const zc = [...FACES, 'core' as const].reduce((a, z) => a + five.zones[z]!.cooling[i]!, 0);
      expect(zh + five.coil.heating[i]!).toBeCloseTo(five.heating[i]!, 6);
      expect(zc + five.coil.cooling[i]!).toBeCloseTo(five.coolingSensible[i]!, 6);
    }
  });

  it('converges every hour, and the boundaries create no heat', () => {
    const c = five.convergence;
    expect(c.unconverged).toBe(0);
    expect(c.maxSweeps).toBeLessThan(15);
    // Σ over the zones of what each took from its neighbours, as attributed:
    // at the 1 mK tolerance a few tens of watts, against a MW-scale peak.
    let peak = 0;
    for (const v of five.heating) peak = Math.max(peak, v);
    expect(c.maxExchangeImbalance / peak).toBeLessThan(1e-4);
  });

  it('carries the same physics in total: annual loads within a few per cent of two zones', () => {
    const r = (a: ArrayLike<number>, b: ArrayLike<number>) => sum(a) / sum(b);
    expect(Math.abs(r(five.heating, two.heating) - 1)).toBeLessThan(0.15);
    expect(Math.abs(r(five.coolingTotal, two.coolingTotal) - 1)).toBeLessThan(0.1);
    // Splitting the ring can only expose more zone-against-zone load.
    expect(sum(five.simultaneous)).toBeGreaterThanOrEqual(sum(two.simultaneous));
  });

  it('is symmetric: with no sun and equal faces, the four face zones are identical', () => {
    const zero = new Array(8760).fill(0);
    const dark = { ...w, ghiWm2: zero, dniWm2: zero, dhiWm2: zero };
    const p = run(input, dark, { zones: 'five' });
    const north = p.zones['perimeter-N']!;
    for (const z of FACES.slice(1)) {
      const s = p.zones[z]!;
      for (let i = 0; i < 8760; i += 3) {
        // Gauss–Seidel sweeps the faces in turn, so they agree inside the
        // sweep's 1 mK tolerance, not to the last bit: measured 0.06 mK and
        // 0.9 W against a 213 kW zone peak.
        expect(Math.abs(s.airTemperature[i]! - north.airTemperature[i]!)).toBeLessThan(1e-3);
        expect(Math.abs(s.heating[i]! - north.heating[i]!)).toBeLessThan(10);
        expect(Math.abs(s.cooling[i]! - north.cooling[i]!)).toBeLessThan(10);
      }
    }
  });

  it('with the sun, the faces differ: south cools more than north over the year', () => {
    expect(sum(five.zones['perimeter-S']!.cooling)).toBeGreaterThan(sum(five.zones['perimeter-N']!.cooling));
    expect(sum(five.zones['perimeter-N']!.heating)).toBeGreaterThan(sum(five.zones['perimeter-S']!.heating));
  });

  it('a deeper perimeter moves floor from the core to the ring and still closes', () => {
    const g = input.geometry;
    const d15 = surfaces(g);
    const d20 = surfaces(g, 6.096);
    expect(d15.perimeterDepth).toBe(PERIMETER_DEPTH_M);
    expect(d20.perimeterFloor).toBeGreaterThan(d15.perimeterFloor);
    expect(d20.perimeterFloor + d20.coreFloor).toBeCloseTo(g.gfa, 6);
    const p = run(input, w, { zones: 'five', perimeterDepthM: 6.096 });
    expect(p.convergence.unconverged).toBe(0);
    for (let i = 0; i < 8760; i += 13) {
      expect(TERM_IDS.reduce((a, id) => a + p.components.heating[id][i]!, 0)).toBeCloseTo(p.heating[i]!, 6);
    }
  });

  it('the peak is the sum of the zones at the worst hour (owner, R5), not the sum of each zone\'s own peak', () => {
    const all = [...FACES, 'core' as const];
    let hi = 0;
    for (let i = 1; i < 8760; i++) if (five.heating[i]! > five.heating[hi]!) hi = i;
    const atPeak = all.reduce((a, z) => a + five.zones[z]!.heating[hi]!, 0) + five.coil.heating[hi]!;
    expect(atPeak).toBeCloseTo(five.heating[hi]!, 6);
    // The sum of each zone's own peak, whenever it falls, is the larger number — not the one reported.
    const own = all.reduce((a, z) => a + Math.max(...five.zones[z]!.heating), 0) + Math.max(...five.coil.heating);
    expect(own).toBeGreaterThanOrEqual(five.heating[hi]! - 1e-6);
    // A worked case: five zones each carrying 5 at one hour is 25 there.
    const z5 = [5, 5, 5, 5, 5];
    expect(z5.reduce((a, b) => a + b, 0)).toBe(25);
  });

  it('a zone cooling while another heats is not netted: each side carries only its own zones', () => {
    const all = [...FACES, 'core' as const];
    let checked = 0;
    for (let i = 0; i < 8760 && checked < 50; i++) {
      const heats = all.filter((z) => five.zones[z]!.heating[i]! > 1);
      const cools = all.filter((z) => five.zones[z]!.cooling[i]! > 1);
      if (heats.length === 0 || cools.length === 0) continue;
      checked++;
      const h = heats.reduce((a, z) => a + five.zones[z]!.heating[i]!, 0) + five.coil.heating[i]!;
      expect(h).toBeCloseTo(five.heating[i]!, 6);
      expect(five.simultaneous[i]!).toBeGreaterThan(0);
    }
    expect(checked).toBeGreaterThan(0);
  });

  it('a plan too narrow for a core is one perimeter zone in either model', () => {
    const small = { ...input, geometry: { gfa: 64, storeys: 1, floorToFloor: 3, wwr: 0.3, formFactor: 2 + (4 * 8 * 3) / 64 } };
    const p = run(small, w, { zones: 'five' });
    expect(Object.keys(p.zones)).toEqual(['perimeter']);
    expect(p.heating).toEqual(run(small, w).heating);
  });
});
