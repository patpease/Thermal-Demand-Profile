import { describe, expect, it } from 'vitest';

import { BUILDING_TYPES } from '../src/model/buildingTypes';
import { typeDefaults } from '../src/model/defaults';

describe('type defaults carry their sources', () => {
  it('every one of the fifteen types resolves, with a source for every value it supplies', () => {
    expect(BUILDING_TYPES).toHaveLength(15);
    for (const t of BUILDING_TYPES) {
      const r = typeDefaults(t.id, '5A');
      for (const [field, source] of Object.entries(r.sources)) expect(source, `${t.id} ${field}`).not.toBe('');
      expect(r.params.occupancy.areaPerPerson).toBeGreaterThan(0);
      // ComStock reports no hot water at all for standalone retail and
      // warehouses; the default is the stock's zero, said so, not a guess.
      expect(r.params.dhw.annualKWhPerM2).toBeGreaterThanOrEqual(0);
    }
  });

  it('takes people from Ch. 18 Table 1 (standing, light work; walking: 250/200 Btu/h) for every type', () => {
    const r = typeDefaults('office-large', '5A');
    expect(r.missing).not.toContain('occupancy.latentPerPerson');
    expect(r.params.occupancy.sensiblePerPerson).toBeCloseTo(73.27, 2);
    expect(r.params.occupancy.latentPerPerson).toBeCloseTo(58.61, 2);
    expect(r.sources['occupancy.latentPerPerson']).toMatch(/Table 1/);
  });

  it('says where a type borrows', () => {
    expect(typeDefaults('supermarket', '5A').sources['gains']).toMatch(/no supermarket model/);
    // Hot water: the stock's borrowing shows where the stock is still the source.
    expect(typeDefaults('supermarket', '8').sources['dhw.annualKWhPerM2']).toMatch(/zone 6B/);
    expect(typeDefaults('hospital', '1A').sources['dhw.annualKWhPerM2']).toMatch(/Hospital prototype, Miami \(zone 1A\)/);
  });
});
