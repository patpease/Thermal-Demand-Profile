import { describe, expect, it } from 'vitest';

import { fromDisplay, LABELS, rFromU, toDisplay, uFromR, W_PER_TON } from '../src/model/units';
import type { Quantity, UnitSystem } from '../src/model/units';

const QUANTITIES: Quantity[] = ['temperature', 'temperatureDelta', 'load', 'coolingLoad', 'energy', 'energyIntensity', 'loadIntensity', 'coolingIntensity', 'area', 'length', 'uValue', 'airflow', 'conductance', 'power', 'powerDensity', 'linearConductance', 'rValue'];

describe('units (rule 1)', () => {
  it('every quantity round-trips in both systems', () => {
    for (const u of ['IP', 'SI'] as UnitSystem[]) {
      for (const q of QUANTITIES) {
        for (const v of [0.37, 21, 12345]) expect(fromDisplay(q, toDisplay(q, v, u), u), `${u} ${q}`).toBeCloseTo(v, 9);
      }
    }
  });

  it('converts the anchors right', () => {
    expect(toDisplay('temperature', 12.7778, 'IP')).toBeCloseTo(55, 3);
    expect(toDisplay('temperatureDelta', 10, 'IP')).toBe(18);
    expect(W_PER_TON).toBeCloseTo(3516.85, 1);
    expect(toDisplay('coolingLoad', 3516.85, 'IP')).toBeCloseTo(1, 4);
    expect(toDisplay('load', 293.07107, 'IP')).toBeCloseTo(1, 6);
    expect(toDisplay('energy', 293071.07, 'IP')).toBeCloseTo(1, 6); // 1 MMBtu
    expect(toDisplay('energyIntensity', 1, 'IP')).toBeCloseTo(0.317, 3);
    expect(toDisplay('uValue', 5.678263, 'IP')).toBeCloseTo(1, 5);
    expect(toDisplay('load', 1000, 'SI')).toBe(1);
    expect(toDisplay('power', 293.07107, 'IP')).toBeCloseTo(1000, 3);
    expect(toDisplay('powerDensity', 10.7639, 'IP')).toBeCloseTo(1, 4); // 1 W/ft²
    // F-factor: 1 Btu/h·ft·°F = 1.7307 W/m·K.
    expect(toDisplay('linearConductance', 1.7307, 'IP')).toBeCloseTo(1, 3);
  });

  it('ft²/ton is a reciprocal: twice the load is half the number', () => {
    expect(toDisplay('coolingIntensity', 40, 'IP')).toBeCloseTo(toDisplay('coolingIntensity', 20, 'IP') / 2, 9);
  });

  it('U ⇄ R both ways, in both systems', () => {
    for (const u of ['IP', 'SI'] as UnitSystem[]) {
      expect(uFromR(rFromU(0.36, u), u)).toBeCloseTo(0.36, 12);
    }
    expect(rFromU(1 / 3.5, 'SI')).toBeCloseTo(3.5, 12); // R-3.5 m²K/W
    expect(rFromU(1 / 3.5, 'IP')).toBeCloseTo(3.5 * 5.678263, 4); // ≈ R-19.9
    // And R-19.9 (IP) typed back is U 0.2857 W/m²K, not its reciprocal.
    expect(uFromR(3.5 * 5.678263, 'IP')).toBeCloseTo(1 / 3.5, 6);
    expect(fromDisplay('uValue', 1 / rFromU(0.36, 'IP'), 'IP')).toBeCloseTo(0.36, 12);
  });

  it('labels every quantity in both systems', () => {
    for (const q of QUANTITIES) {
      expect(LABELS.IP[q]).toBeTruthy();
      expect(LABELS.SI[q]).toBeTruthy();
    }
  });
});
