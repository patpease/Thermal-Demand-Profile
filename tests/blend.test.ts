import { describe, expect, it } from 'vitest';

import { blend, checkMix, MixError } from '../src/engine/blend';
import { designDays } from '../src/engine/rts/designDays';
import { WARMUP, typeDefaults } from '../src/model/defaults';
import type { BuildingTypeId, TypeParams } from '../src/model/types';
import { boston2024, bostonOffice } from './helpers/fixtures';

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
    expect(b.heatSet[saturdayNoon]).toBeCloseTo(((70 - 32) * 5) / 9, 12); // 70 °F (owner, 19 Oct 2026)
  });

  it('ventilates for design occupancy on the HVAC schedule (62.1 VRP)', () => {
    const b = blend([office], 0);
    const expected = office.ventilation.perPerson / office.occupancy.areaPerPerson + office.ventilation.perArea;
    expect(b.outdoorAir[12]).toBeCloseTo(expected, 12);
    expect(b.outdoorAir[2]).toBe(0);
  });
});

describe('the morning warm-up (owner, 18 Oct 2026: PNNL-23269 §2.4.5, 90.1 §6.4.3.3.3, §6.4.3.4.2)', () => {
  const c = office.control;
  const day = (d: number, h: number) => d * 24 + h;
  const noWarmup = (t: TypeParams): TypeParams => ({ ...t, control: { ...t.control, warmupHours: 0 } });

  it('is a cited 2 h default, resolved with its source', () => {
    expect(WARMUP.hours).toBe(2);
    expect(office.control.warmupHours).toBe(2);
    const d = typeDefaults('office-large', '5A');
    expect(d.sources['control.warmupHours']).toMatch(/PNNL-23269.*§2\.4\.5/);
    expect(d.sources['control.warmupHours']).toMatch(/6\.4\.3\.3\.3/);
    expect(d.sources['control.warmupHours']).toMatch(/6\.4\.3\.4\.2/);
  });

  it('gives the 2 h before the HVAC start the occupied setpoints, a step, with dampers closed and not occupied', () => {
    const b = blend([office], 0); // day 0 is a Monday; the office starts at 06:00
    for (const h of [4, 5]) {
      const i = day(1, h); // Tuesday
      expect(b.heatSet[i]).toBe(c.heatOccupied);
      expect(b.coolSet[i]).toBe(c.coolOccupied);
      expect(b.outdoorAir[i]).toBe(0);
      expect(b.occupied[i]).toBe(0);
    }
    expect(b.heatSet[day(1, 3)]).toBe(c.heatSetback);
    expect(b.coolSet[day(1, 3)]).toBe(c.coolSetback);
    expect(b.heatSet[day(1, 19)]).toBe(c.heatSetback); // evening: setback at once
  });

  it('runs on the Monday after a setback weekend, and not at the weekend', () => {
    const b = blend([office], 0);
    expect(b.heatSet[day(7, 4)]).toBe(c.heatOccupied); // Monday of week 2
    expect(b.heatSet[day(7, 5)]).toBe(c.heatOccupied);
    expect(b.outdoorAir[day(7, 5)]).toBe(0);
    for (const d of [5, 6]) for (let h = 0; h < 24; h++) expect(b.heatSet[day(d, h)]).toBe(c.heatSetback);
  });

  it('leaves every always-on type exactly as it was', () => {
    for (const id of ['hospital', 'hotel', 'single-family', 'small-multifamily', 'large-multifamily'] satisfies BuildingTypeId[]) {
      const t = typeDefaults(id, '5A').params;
      const a = blend([t], 0);
      const b = blend([noWarmup(t)], 0);
      expect(a.heatSet, id).toEqual(b.heatSet);
      expect(a.coolSet, id).toEqual(b.coolSet);
      expect(a.outdoorAir, id).toEqual(b.outdoorAir);
    }
  });

  it('changes only the setpoints: outdoor air, occupied and gains are as with it off', () => {
    const a = blend([office], 0);
    const b = blend([noWarmup(office)], 0);
    expect(a.outdoorAir).toEqual(b.outdoorAir);
    expect(a.occupied).toEqual(b.occupied);
    expect(a.people).toEqual(b.people);
    let moved = 0;
    for (let i = 0; i < a.heatSet.length; i++) if (a.heatSet[i] !== b.heatSet[i]) moved++;
    expect(moved).toBe(2 * 5 * 52 + 2); // two hours on every workday (the year has 53 Mondays)
  });

  it('wraps a start before 02:00 into the previous day', () => {
    const early: TypeParams = { ...office, weekend: 'same', control: { ...c, hvac: Array.from({ length: 24 }, (_, h) => (h >= 1 && h < 13 ? 1 : 0)) } };
    const b = blend([early], 0);
    expect(b.heatSet[day(3, 0)]).toBe(c.heatOccupied);
    expect(b.heatSet[day(2, 23)]).toBe(c.heatOccupied);
    expect(b.heatSet[day(2, 22)]).toBe(c.heatSetback);
    expect(b.outdoorAir[day(2, 23)]).toBe(0);
    // Hour 0 of the year wraps to the year's last hour.
    expect(b.heatSet[8759]).toBe(c.heatOccupied);
  });

  it('takes a part hour as its share of the setpoint step', () => {
    const b = blend([{ ...office, control: { ...c, warmupHours: 1.5 } }], 0);
    expect(b.heatSet[day(1, 5)]).toBe(c.heatOccupied);
    expect(b.heatSet[day(1, 4)]).toBeCloseTo((c.heatOccupied + c.heatSetback) / 2, 12);
    expect(b.heatSet[day(1, 3)]).toBe(c.heatSetback);
    expect(() => checkMix([{ ...office, control: { ...c, warmupHours: -1 } }])).toThrow(/warm-up/);
  });

  it('leaves the design days alone (owner): heating steady state, cooling RTS, design outdoor air', () => {
    const w = boston2024();
    const on = bostonOffice();
    const off = bostonOffice([noWarmup(on.mix[0]!)]);
    expect(designDays(on, w)).toEqual(designDays(off, w));
    expect(Math.max(...blend(on.mix, w.firstWeekday).outdoorAir)).toBe(Math.max(...blend(off.mix, w.firstWeekday).outdoorAir));
  });
});
