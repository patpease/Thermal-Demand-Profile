/**
 * R11 (equipment on the perimeter only) and R12 (supply airflow above the
 * outdoor air): both default to today's model, byte for byte; either moves
 * heat the way the owner described, and neither creates or destroys any.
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
    expect(hospital.ventilation.supplyPerArea).toBeCloseTo(designOutdoorAir(hospital), 15);
    const r = resolveType({ id: 'hospital', pct: 100, overrides: { areaPerPerson: 5 } }, '5A');
    expect(r.params.ventilation.supplyPerArea).toBeCloseTo(designOutdoorAir(r.params), 15);
    expect(r.sources.supplyAir.kind).toBe('derived');
    const typed = resolveType({ id: 'hospital', pct: 100, overrides: { supplyAir: 0.005 } }, '5A');
    expect(typed.params.ventilation.supplyPerArea).toBe(0.005);
    expect(typed.sources.supplyAir.kind).toBe('user');
  });

  it('never supplies less than the outdoor air', () => {
    const b = blend([supplied(hospital, 0)], w.firstWeekday);
    expect(b.supplyAir).toEqual(b.outdoorAir);
  });

  it('reheats: more supply is more heating AND more cooling, the coil carrying the return air', () => {
    const base = run(bostonOffice([hospital]), w);
    const more = run(bostonOffice([supplied(hospital, 5e-3)]), w);
    expect(sum(more.heating)).toBeGreaterThan(sum(base.heating) * 2);
    expect(sum(more.coil.cooling)).toBeGreaterThan(sum(base.coil.cooling) * 2);
    expect(sum(more.zones.core!.heating)).toBeGreaterThan(sum(base.zones.core!.heating));
    // The design heating day reheats the whole supply; the cooling day nets it at the block.
    const d0 = designDays(bostonOffice([hospital]), w);
    const d1 = designDays(bostonOffice([supplied(hospital, 5e-3)]), w);
    expect(d1.heating.load).toBeGreaterThan(d0.heating.load);
    expect(d1.cooling!.worst.peak).toBeCloseTo(d0.cooling!.worst.peak, 6);
  });
});

describe('equipment on the perimeter only (R11)', () => {
  const perimeter: TypeParams = { ...hospital, equipment: { ...hospital.equipment, placement: 'perimeter' } };

  it('moves the equipment, never the total', () => {
    const a = blend([hospital], w.firstWeekday);
    const b = blend([perimeter], w.firstWeekday);
    expect(sum(b.equipment)).toBe(0);
    expect(sum(b.equipmentPerimeter)).toBeCloseTo(sum(a.equipment), 6);
  });

  it('puts none of it in the core, so the core can reheat', () => {
    const p = run(bostonOffice([perimeter]), w);
    expect(sum(p.zones.core!.heating)).toBeGreaterThan(sum(run(bostonOffice([hospital]), w).zones.core!.heating));
  });
});
