import { describe, expect, it } from 'vitest';

import { ctsFiniteDifference, ctsHarmonic, decrementAndLag, tabulate, transfer } from '../src/engine/rts/cts';
import { CTS_SOURCE, GENERATED_CTS } from '../src/engine/rts/generated/cts';
import { assemblyU, ROOF_ASSEMBLIES, WALL_ASSEMBLIES } from '../src/model/constructions';
import type { Assembly } from '../src/model/constructions';
import { generate } from '../scripts/generate-cts';

/**
 * The back-check of the generated conduction time series (owner, 15 Oct
 * 2026): two independent methods, the generated table, and physics a reader
 * can verify without the Handbook.
 */
const ALL: Assembly[] = [...Object.values(WALL_ASSEMBLIES), ...Object.values(ROOF_ASSEMBLIES)];

describe('generated CTS — back-check', () => {
  it('the committed table is what the generator makes (run npm run generate:cts)', () => {
    expect(JSON.parse(JSON.stringify(generate()))).toEqual(JSON.parse(JSON.stringify(GENERATED_CTS)));
  });

  it('every series sums to 1 — 24 pulses add to a steady kelvin, which U carries exactly', () => {
    for (const a of ALL) {
      expect(ctsHarmonic(a).reduce((s, v) => s + v, 0)).toBeCloseTo(1, 6);
      expect(ctsFiniteDifference(a).reduce((s, v) => s + v, 0)).toBeCloseTo(1, 6);
    }
    for (const g of [...Object.values(GENERATED_CTS.walls), ...Object.values(GENERATED_CTS.roofs)]) {
      expect(g.cts.reduce((s, v) => s + v, 0)).toBeCloseTo(1, 9);
      expect(Math.min(...g.cts)).toBeGreaterThanOrEqual(0);
    }
  });

  it('the harmonic method and an independent finite-difference solution agree within 0.4 points every hour', () => {
    for (const a of ALL) {
      const h = ctsHarmonic(a);
      const f = ctsFiniteDifference(a, { dt: 20, maxSlice: 0.002 });
      const worst = Math.max(...h.map((v, j) => Math.abs(v - f[j]!)));
      expect(worst, a.id).toBeLessThan(0.004);
    }
  });

  it('the finite-difference error shrinks with its time step — the harmonic method is the converged one', () => {
    const a = WALL_ASSEMBLIES['metal-panel'];
    const h = ctsHarmonic(a);
    const gap = (dt: number) => Math.max(...ctsFiniteDifference(a, { dt, maxSlice: 0.002 }).map((v, j) => Math.abs(v - h[j]!)));
    expect(gap(20)).toBeLessThan(gap(60));
    expect(gap(5)).toBeLessThan(gap(20));
  });

  it('a pure resistance answers in the same hour', () => {
    const film: Assembly = { id: 'film', label: 'resistance only', layers: [{ name: 'gap', thickness: 0, conductivity: 0, density: 0, specificHeat: 0, resistance: 2 }], rOutside: 0.04, rInside: 0.13 };
    // The hardest case for the series: nothing damps the high harmonics, so
    // truncating at 4,000 leaves its tail, about 4.9/N ≈ 0.1%. Any mass in
    // the assembly damps the tail and the error vanishes.
    const c = ctsHarmonic(film);
    expect(Math.abs(c[0]! - 1)).toBeLessThan(2e-3);
    expect(Math.max(...c.slice(1).map(Math.abs))).toBeLessThan(2e-3);
  });

  it('a single slab’s transfer is λγ / sinh(γd), the closed form', () => {
    const slab: Assembly = { id: 'slab', label: 'concrete', layers: [{ name: 'c', thickness: 0.2, conductivity: 1.8, density: 2300, specificHeat: 900 }], rOutside: 0, rInside: 0 };
    const w = (2 * Math.PI) / 86400;
    const k = Math.sqrt((w * 2300 * 900) / 1.8) / Math.SQRT2;
    const gd = [k * 0.2, k * 0.2];
    // sinh(a + ib) = sinh a cos b + i cosh a sin b; λγ = 1.8·k(1 + i).
    const sh = [Math.sinh(gd[0]!) * Math.cos(gd[1]!), Math.cosh(gd[0]!) * Math.sin(gd[1]!)];
    const num = [1.8 * k, 1.8 * k];
    const d = sh[0]! ** 2 + sh[1]! ** 2;
    const expected = [(num[0]! * sh[0]! + num[1]! * sh[1]!) / d, (num[1]! * sh[0]! - num[0]! * sh[1]!) / d];
    const got = transfer(slab, w);
    expect(got[0]).toBeCloseTo(expected[0]!, 9);
    expect(got[1]).toBeCloseTo(expected[1]!, 9);
  });

  it('mass delays and damps: masonry lags most, a metal panel almost not at all', () => {
    const lag = (a: Assembly) => decrementAndLag(a).lagHours;
    expect(lag(WALL_ASSEMBLIES['metal-panel'])).toBeLessThan(1);
    expect(lag(WALL_ASSEMBLIES['brick-cmu'])).toBeGreaterThan(8);
    expect(lag(WALL_ASSEMBLIES['brick-cmu'])).toBeGreaterThan(lag(WALL_ASSEMBLIES['precast-concrete']));
    expect(lag(ROOF_ASSEMBLIES['concrete-deck'])).toBeGreaterThan(lag(ROOF_ASSEMBLIES['metal-deck']));
    expect(decrementAndLag(WALL_ASSEMBLIES['brick-cmu']).decrement).toBeLessThan(decrementAndLag(WALL_ASSEMBLIES['steel-stud']).decrement);
  });

  it('the CTS centre of mass sits near ISO 13786’s time lag', () => {
    for (const a of ALL) {
      const c = ctsHarmonic(a);
      // Circular mean hour of the series, against the 24-h harmonic's lag.
      const x = c.reduce((s, v, j) => s + v * Math.cos((2 * Math.PI * j) / 24), 0);
      const y = c.reduce((s, v, j) => s + v * Math.sin((2 * Math.PI * j) / 24), 0);
      const centre = (((Math.atan2(y, x) / (2 * Math.PI)) * 24) % 24 + 24) % 24;
      expect(Math.abs(centre - decrementAndLag(a).lagHours), a.id).toBeLessThan(0.01);
    }
  });

  it('U from the layers is one over the sum of resistances, films included', () => {
    const a = WALL_ASSEMBLIES['precast-concrete'];
    expect(assemblyU(a)).toBeCloseTo(1 / (0.04 + 0.2 / 1.8 + 0.05 / 0.025 + 0.013 / 0.16 + 0.13), 9);
  });

  it('is labelled as the tool’s, never as ASHRAE’s', () => {
    expect(CTS_SOURCE).toMatch(/interim, not ASHRAE/);
  });

  it('tabulating keeps the sum exact and drops nothing real', () => {
    const t = tabulate([0.5, 0.30004, 0.2, -1e-6, ...new Array(20).fill(0)]);
    expect(t.reduce((s, v) => s + v, 0)).toBeCloseTo(1, 12);
    expect(Math.min(...t)).toBe(0);
  });
});
