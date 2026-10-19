import { describe, expect, it } from 'vitest';

import { run, WeatherError } from '../src/engine/run';
import { TERM_IDS } from '../src/engine/simulate';
import { typeDefaults } from '../src/model/defaults';
import { boston2024, bostonOffice } from './helpers/fixtures';

const w = boston2024();
const input = bostonOffice();
const p = run(input, w);
const sum = (a: ArrayLike<number>) => {
  let s = 0;
  for (let i = 0; i < a.length; i++) s += a[i]!;
  return s;
};
const kwhPerM2 = (a: ArrayLike<number>) => sum(a) / 1000 / input.geometry.gfa;

describe('the 8760 (five-zone 5R1C, the default)', () => {
  it('is 8760 hours of non-negative heating, cooling, latent and DHW', () => {
    for (const s of [p.heating, p.coolingSensible, p.coolingLatent, p.dhw, p.simultaneous]) {
      expect(s).toHaveLength(8760);
      expect(Math.min(...s)).toBeGreaterThanOrEqual(0);
    }
  });

  it('every component family sums to its total, hour by hour (PLAN §5.7)', () => {
    for (let i = 0; i < 8760; i += 7) {
      const h = TERM_IDS.reduce((a, id) => a + p.components.heating[id][i]!, 0);
      const c = TERM_IDS.reduce((a, id) => a + p.components.cooling[id][i]!, 0);
      expect(h).toBeCloseTo(p.heating[i]!, 6);
      expect(c).toBeCloseTo(p.coolingSensible[i]!, 6);
    }
  });

  it('the zones and the coil add to the building and are never netted', () => {
    for (let i = 0; i < 8760; i += 11) {
      const zones = Object.values(p.zones);
      expect(zones.reduce((a, z) => a + z!.heating[i]!, 0) + p.coil.heating[i]!).toBeCloseTo(p.heating[i]!, 6);
      expect(zones.reduce((a, z) => a + z!.cooling[i]!, 0) + p.coil.cooling[i]!).toBeCloseTo(p.coolingSensible[i]!, 6);
    }
  });

  it('outdoor air at the coil: heated in winter while the core cools — simultaneous load (owner, 15 Oct)', () => {
    // Mostly the shoulder seasons: in deep winter the 55 °F supply and the
    // cold perimeter next door already cool the core.
    let both = 0;
    for (let i = 0; i < 8760; i++) if (p.coil.heating[i]! > 0 && p.zones.core!.cooling[i]! > 0) both++;
    expect(both).toBeGreaterThan(200);
    expect(p.simultaneous.filter((v) => v > 0).length).toBeGreaterThan(300);
    // The coil heats outdoor air in winter and cools it in summer.
    expect(p.coil.heating[12]! > 0 || p.coil.heating[36]! > 0).toBe(true);
    expect(sum(p.coil.cooling.slice(181 * 24, 212 * 24))).toBeGreaterThan(0);
  });

  it('heats in winter and cools in summer, and the sun is a cooling term, never a heating one', () => {
    const jan = (a: Float64Array) => sum(a.slice(0, 31 * 24));
    const jul = (a: Float64Array) => sum(a.slice(181 * 24, 212 * 24));
    expect(jan(p.heating)).toBeGreaterThan(jul(p.heating));
    expect(jul(p.coolingSensible)).toBeGreaterThan(jan(p.coolingSensible));
    expect(sum(p.components.heating.solar)).toBe(0);
    expect(sum(p.components.cooling.solar)).toBeGreaterThan(0);
  });

  it('carries latent load in a humid July and none in January', () => {
    expect(sum(p.coolingLatent.slice(181 * 24, 212 * 24))).toBeGreaterThan(0);
    // January: only the occupants' moisture, and only when occupied.
    for (let i = 0; i < 31 * 24; i++) if (!p.occupied[i]) expect(p.coolingLatent[i]).toBe(0);
  });

  it('simultaneous load is never more than either side', () => {
    for (let i = 0; i < 8760; i++) {
      expect(p.simultaneous[i]!).toBeLessThanOrEqual(p.heating[i]! + 1e-9);
      expect(p.simultaneous[i]!).toBeLessThanOrEqual(p.coolingTotal[i]! + 1e-9);
    }
  });

  it('is deterministic: the same input gives the same year', () => {
    expect(run(input, w).heating).toEqual(p.heating);
  });

  it('a type mix runs, and its DHW is the mix’s', () => {
    const office = { ...input.mix[0]!, share: 0.8 };
    const retail = { ...typeDefaults('retail-standalone', '5A').params, share: 0.15 };
    const restaurant = { ...typeDefaults('restaurant', '5A').params, share: 0.05 };
    const m = run(bostonOffice([office, retail, restaurant]), w);
    const expected = 0.8 * office.dhw.annualKWhPerM2 + 0.15 * retail.dhw.annualKWhPerM2 + 0.05 * restaurant.dhw.annualKWhPerM2;
    expect(kwhPerM2(m.dhw)).toBeCloseTo(expected, 6);
  });

  it('refuses a weather year that is not 8760 hours', () => {
    expect(() => run(input, { ...w, dryBulbC: w.dryBulbC.slice(0, 100) })).toThrow(WeatherError);
  });

  it('golden numbers for the test office in Boston 2024 (kWh/m²·yr) — a change that moves them is deliberate', () => {
    expect({
      heating: Number(kwhPerM2(p.heating).toFixed(1)),
      coolingSensible: Number(kwhPerM2(p.coolingSensible).toFixed(1)),
      coolingLatent: Number(kwhPerM2(p.coolingLatent).toFixed(1)),
      dhw: Number(kwhPerM2(p.dhw).toFixed(2)),
    }).toMatchInlineSnapshot(`
      {
        "coolingLatent": 10.9,
        "coolingSensible": 57.1,
        "dhw": 2.7,
        "heating": 21.1,
      }
    `);
  });
});
