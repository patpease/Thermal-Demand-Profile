import { describe, expect, it } from 'vitest';

import { idealHour, MASS_CLASSES, solveHour, splitGains, zoneConstants } from '../src/engine/iso13790';
import type { HourDrive } from '../src/engine/iso13790';

/** Deterministic pseudo-random numbers, so a failure reproduces. */
function rng(seed: number) {
  let s = seed;
  return () => ((s = (s * 1103515245 + 12345) % 2 ** 31) / 2 ** 31);
}

describe('ISO 13790 5R1C, one hour', () => {
  it('conserves energy at the air, surface and mass nodes for any drive', () => {
    const r = rng(7);
    for (let k = 0; k < 200; k++) {
      const z = zoneConstants(50 + 500 * r(), 'medium', 20 + 200 * r());
      const hTrW = 100 * r();
      const split = splitGains(z, hTrW, 5000 * r(), 3000 * r(), 0);
      const d: HourDrive = { thetaE: -20 + 50 * r(), thetaOp: -20 + 60 * r(), thetaSup: -20 + 50 * r(), hVe: 10 + 300 * r(), hTrW, ...split };
      const prev = 5 + 20 * r();
      const phiHc = -20000 + 40000 * r();
      const t = solveHour(z, d, prev, phiHc);
      const h1 = d.hVe; // air node: ventilation to supply, H_is to surface
      const air = z.htrIs * (t.thetaS - t.thetaAir) + h1 * (d.thetaSup - t.thetaAir) + d.phiIa + phiHc;
      const surface = z.htrIs * (t.thetaAir - t.thetaS) + z.htrMs * (t.thetaM - t.thetaS) + d.hTrW * (d.thetaE - t.thetaS) + d.phiSt;
      const mass = z.htrMs * (t.thetaS - t.thetaM) + z.htrEm * (d.thetaOp - t.thetaM) + d.phiM - (z.cm / 3600) * (t.thetaMEnd - prev);
      const scale = Math.abs(phiHc) + 10000;
      expect(Math.abs(air) / scale).toBeLessThan(1e-9);
      expect(Math.abs(surface) / scale).toBeLessThan(1e-9);
      expect(Math.abs(mass) / scale).toBeLessThan(1e-9);
    }
  });

  it('holds a setpoint exactly with an ideal load, and floats inside the band', () => {
    const z = zoneConstants(100, 'medium', 50);
    const d: HourDrive = { thetaE: -10, thetaOp: -10, thetaSup: -10, hVe: 60, hTrW: 40, ...splitGains(z, 40, 0, 0, 0) };
    const held = idealHour(z, d, 18, 21, 24);
    expect(held.thetaAir).toBeCloseTo(21, 9);
    expect(held.phiHc).toBeGreaterThan(0);
    const warm: HourDrive = { ...d, thetaE: 22, thetaOp: 22, thetaSup: 22 };
    expect(idealHour(z, warm, 22, 21, 24).phiHc).toBe(0);
  });

  it('settles to the steady-state loss of the network', () => {
    const z = zoneConstants(100, 'medium', 50);
    const d: HourDrive = { thetaE: 0, thetaOp: 0, thetaSup: 0, hVe: 60, hTrW: 40, ...splitGains(z, 40, 0, 0, 0) };
    let m = 20;
    let q = 0;
    for (let k = 0; k < 5000; k++) {
      const r = idealHour(z, d, m, 20, 20);
      m = r.thetaMEnd;
      q = r.phiHc;
    }
    // Air at 20 °C: ventilation directly; the rest through H_is to a surface
    // that loses through the window and, via the mass, the opaque path.
    const series = (a: number, b: number) => 1 / (1 / a + 1 / b);
    const hOpaque = series(z.htrMs, z.htrEm);
    const expected = 20 * (d.hVe + series(z.htrIs, d.hTrW + hOpaque));
    expect(q).toBeCloseTo(expected, 3);
  });

  it('uses Table 12’s construction classes', () => {
    expect(MASS_CLASSES.medium).toEqual({ am: 2.5, cm: 165_000 });
    expect(MASS_CLASSES.heavy).toEqual({ am: 3.0, cm: 260_000 });
    const z = zoneConstants(10, 'medium', 0);
    expect(z.htrMs).toBeCloseTo(9.1 * 25, 9);
    expect(z.htrIs).toBeCloseTo(3.45 * 45, 9);
  });
});
