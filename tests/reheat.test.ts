/**
 * R12: supply airflow above the outdoor air. The default for every type but
 * the hospital is today's model, byte for byte; more supply reheats.
 */
import { describe, expect, it } from 'vitest';

import { blend } from '../src/engine/blend';
import { designDays } from '../src/engine/rts/designDays';
import { run } from '../src/engine/run';
import { designOutdoorAir, typeDefaults } from '../src/model/defaults';
import { resolveType } from '../src/model/project';
import type { TypeParams } from '../src/model/types';
import { fromDisplay, toDisplay } from '../src/model/units';
import { boston2024, bostonOffice } from './helpers/fixtures';

const w = boston2024();
const hospital = typeDefaults('hospital', '5A').params;
const sum = (a: ArrayLike<number>) => {
  let s = 0;
  for (let i = 0; i < a.length; i++) s += a[i]!;
  return s;
};
const supplied = (t: TypeParams, si: number): TypeParams => ({ ...t, ventilation: { ...t.ventilation, supplyPerArea: si } });

describe('supply airflow (R12)', () => {
  it('converts cfm/ft² and L/s·m² both ways', () => {
    expect(toDisplay('airflowIntensity', fromDisplay('airflowIntensity', 1, 'IP'), 'IP')).toBeCloseTo(1, 12);
    expect(toDisplay('airflowIntensity', fromDisplay('airflowIntensity', 5, 'SI'), 'SI')).toBeCloseTo(5, 12);
    // 1 cfm/ft² is 5.08 L/s·m².
    expect(toDisplay('airflowIntensity', fromDisplay('airflowIntensity', 1, 'IP'), 'SI')).toBeCloseTo(5.08, 2);
  });

  it('defaults to the outdoor air, and follows an edited area per person', () => {
    const office = typeDefaults('office-large', '5A').params;
    expect(office.ventilation.supplyPerArea).toBeCloseTo(designOutdoorAir(office), 15);
    const r = resolveType({ id: 'office-large', pct: 100, overrides: { areaPerPerson: 5 } }, '5A');
    expect(r.params.ventilation.supplyPerArea).toBeCloseTo(designOutdoorAir(r.params), 15);
    expect(r.sources.supplyAir.kind).toBe('derived');
  });

  it('gives a hospital 1 cfm/ft² supply, half of it outdoor air (owner, 21 Oct 2026)', () => {
    expect(toDisplay('airflowIntensity', hospital.ventilation.supplyPerArea, 'IP')).toBeCloseTo(1, 9);
    expect(toDisplay('airflowIntensity', designOutdoorAir(hospital), 'IP')).toBeCloseTo(0.5, 9);
    const r = resolveType({ id: 'hospital', pct: 100, overrides: { areaPerPerson: 5 } }, '5A');
    expect(r.params.ventilation.supplyPerArea).toBe(hospital.ventilation.supplyPerArea);
    expect(r.sources.supplyAir.kind).toBe('tool');
  });

  it('takes a typed supply as the user’s', () => {
    const typed = resolveType({ id: 'hospital', pct: 100, overrides: { supplyAir: 0.005 } }, '5A');
    expect(typed.params.ventilation.supplyPerArea).toBe(0.005);
    expect(typed.sources.supplyAir.kind).toBe('user');
  });

  it('mixes outdoor and return air by flow, every hour', () => {
    const p = run(bostonOffice([hospital]), w);
    const i = 14 * 24 + 6; // 15 January, 06:00: the mix sits between outdoor and room
    expect(p.coil.mixedAirC[i]).toBeGreaterThan(w.dryBulbC[i]!);
    expect(p.coil.mixedAirC[i]).toBeLessThan(hospital.control.heatOccupied);
    const office = run(bostonOffice(), w);
    expect(office.coil.mixedAirC[14 * 24 + 12]).toBeCloseTo(w.dryBulbC[14 * 24 + 12]!, 12); // a Monday noon, no return air: the outdoor air
  });

  it('never supplies less than the outdoor air', () => {
    const b = blend([supplied(hospital, 0)], w.firstWeekday);
    expect(b.supplyAir).toEqual(b.outdoorAir);
  });

  it('reheats: more supply is more heating AND more cooling, the coil carrying the return air', () => {
    // The hospital with no return air (supply = its outdoor air) against its default 1 cfm/ft².
    const base = run(bostonOffice([supplied(hospital, 0)]), w);
    const more = run(bostonOffice([hospital]), w);
    expect(sum(more.heating)).toBeGreaterThan(sum(base.heating) * 1.2);
    expect(sum(more.coil.cooling)).toBeGreaterThan(sum(base.coil.cooling) * 2);
    expect(sum(more.zones.core!.heating)).toBeGreaterThan(sum(base.zones.core!.heating));
    // Design heating: the zones reheat the whole supply, and the return air
    // warms the mix so the coil heats exactly that much less — the total is
    // the outdoor air's while the mix stays below supply.
    const d0 = designDays(bostonOffice([supplied(hospital, 0)]), w);
    const d1 = designDays(bostonOffice([hospital]), w);
    expect(d1.heating.components.ventilation!).toBeGreaterThan(d0.heating.components.ventilation!);
    expect(d1.heating.components['outdoor-air']!).toBeLessThan(d0.heating.components['outdoor-air']!);
    expect(d1.heating.load).toBeCloseTo(d0.heating.load, 3);
    // Cooling counts the coil's return-air load, and a zone the supply overcools adds nothing (R14).
    expect(d1.cooling!.worst.peak).toBeGreaterThan(d0.cooling!.worst.peak);
  });
});
