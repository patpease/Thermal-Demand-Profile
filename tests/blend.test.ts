import { describe, expect, it } from 'vitest';

import { blend, checkMix, MixError } from '../src/engine/blend';
import { typeDefaults } from '../src/model/defaults';

const office = typeDefaults('office-large', '5A').params;
const hotel = typeDefaults('hotel', '5A').params;

describe('the type mix (D14)', () => {
  it('takes one to five types summing to 100%', () => {
    expect(() => checkMix([office])).not.toThrow();
    expect(() => checkMix([{ ...office, share: 0.8 }])).toThrow(/80.0%/);
    expect(() => checkMix([])).toThrow(MixError);
    expect(() => checkMix(Array.from({ length: 6 }, () => ({ ...office, share: 1 / 6 })))).toThrow(/one to five/);
  });

  it('weights each hour by floor share, from each type’s own schedule', () => {
    const mixed = blend([{ ...office, share: 0.5 }, { ...hotel, share: 0.5 }], 0);
    const a = blend([office], 0);
    const b = blend([hotel], 0);
    for (const i of [3, 10, 20, 5000]) {
      expect(mixed.lighting[i]).toBeCloseTo((a.lighting[i]! + b.lighting[i]!) / 2, 12);
      expect(mixed.heatSet[i]).toBeCloseTo((a.heatSet[i]! + b.heatSet[i]!) / 2, 12);
    }
  });

  it('sets an office back at the weekend, with no outdoor air', () => {
    const b = blend([office], 0); // day 0 is a Monday
    const saturdayNoon = 5 * 24 + 12;
    const mondayNoon = 12;
    expect(b.occupied[mondayNoon]).toBe(1);
    expect(b.occupied[saturdayNoon]).toBe(0);
    expect(b.outdoorAir[saturdayNoon]).toBe(0);
    expect(b.heatSet[saturdayNoon]).toBe(15.6);
  });

  it('ventilates for design occupancy on the HVAC schedule (62.1 VRP)', () => {
    const b = blend([office], 0);
    const expected = office.ventilation.perPerson / office.occupancy.areaPerPerson + office.ventilation.perArea;
    expect(b.outdoorAir[12]).toBeCloseTo(expected, 12);
    expect(b.outdoorAir[2]).toBe(0);
  });
});
