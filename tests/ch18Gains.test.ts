import { describe, expect, it } from 'vitest';

import { TABLE_14, windowConductionRadiant } from '../src/engine/rts/ch18';
import { middle, peopleW, perFt2ToPerM2, TABLE_1, TABLE_2, TABLE_3, TABLE_11, TABLE_12, TABLE_15 } from '../src/model/ch18Gains';

describe('Ch. 18 gain tables, as transcribed', () => {
  it('Table 1: sensible + latent is the adjusted total on every row', () => {
    for (const r of TABLE_1) expect([r.activity, r.sensible + r.latent]).toEqual([r.activity, r.totalAdjusted]);
    expect(TABLE_1).toHaveLength(13);
  });

  it('Table 1 in SI: moderately active office work, 250/200 Btu/h ≈ 73/59 W', () => {
    const w = peopleW(TABLE_1.find((r) => r.activity === 'Moderately active office work')!);
    expect(w.sensible).toBeCloseTo(73.27, 2);
    expect(w.latent).toBeCloseTo(58.61, 2);
  });

  it('Table 2: every LPD is a plausible W/ft², and open office converts to 6.57 W/m²', () => {
    const all = Object.values(TABLE_2).flatMap((g) => Object.values(g));
    expect(all.length).toBe(99); // counted on the page: 36 + 29 + 34
    for (const v of all) expect(v > 0 && v < 3).toBe(true);
    expect(perFt2ToPerM2(TABLE_2['Office']!['Open plan']!)).toBeCloseTo(6.566, 3);
  });

  it('Tables 3, 14, 15: every fraction in 0–1, every range ordered', () => {
    for (const r of TABLE_3) for (const [lo, hi] of [r.spaceFraction, r.radiativeFraction]) expect(0 <= lo && lo <= hi && hi <= 1).toBe(true);
    expect(middle(TABLE_3[0]!.radiativeFraction)).toBeCloseTo(0.58, 10);
    for (const s of TABLE_15) {
      const [lo, hi] = typeof s.absorptance === 'number' ? [s.absorptance, s.absorptance] : s.absorptance;
      expect(0 < lo && lo <= hi && hi < 1).toBe(true);
    }
    expect(windowConductionRadiant(0.6)).toBe(0.33);
    expect(windowConductionRadiant(0.4)).toBe(0.46);
    expect(TABLE_14.roof).toBe(0.6);
  });

  it('Tables 11 and 12: load factors rise with intensity; diversity is a percentage', () => {
    expect(TABLE_11).toHaveLength(14);
    expect(TABLE_11[0]!.loadFactor).toBe(0.34);
    expect(TABLE_11.at(-1)!.loadFactor).toBe(1.53);
    for (const r of TABLE_12) expect(r.diversityPct > 0 && r.diversityPct <= 100).toBe(true);
  });
});
