import { describe, expect, it } from 'vitest';

import { dhwLoads, mainsTemperatures } from '../src/engine/dhw';
import { typeDefaults } from '../src/model/defaults';
import { boston2024 } from './helpers/fixtures';

const w = boston2024();

describe('domestic hot water', () => {
  it('delivers exactly the annual intensity, whatever the mains do', () => {
    const office = typeDefaults('office-large', '5A').params;
    const loads = dhwLoads([office], 10_000, 60, w.dryBulbC);
    const kwh = loads.reduce((a, b) => a + b, 0) / 1000;
    expect(kwh).toBeCloseTo(office.dhw.annualKWhPerM2 * 10_000, 3);
  });

  it('carries more on a winter day than a summer one, by the mains lift', () => {
    const office = typeDefaults('office-large', '5A').params;
    const loads = dhwLoads([office], 10_000, 60, w.dryBulbC);
    const day = (d: number) => loads.slice(d * 24, d * 24 + 24).reduce((a, b) => a + b, 0);
    expect(day(45)).toBeGreaterThan(day(225));
  });

  it('mains water follows the season with a lag, between plausible bounds', () => {
    const mains = mainsTemperatures(w.dryBulbC);
    expect(mains).toHaveLength(365);
    const coldest = mains.indexOf(Math.min(...mains));
    const warmest = mains.indexOf(Math.max(...mains));
    expect(coldest).toBeGreaterThan(30); // after the coldest air
    expect(warmest).toBeGreaterThan(200);
    expect(Math.min(...mains)).toBeGreaterThan(0);
    expect(Math.max(...mains)).toBeLessThan(25);
  });

  it('weights a mix by floor share and each type’s own draw', () => {
    const office = { ...typeDefaults('office-large', '5A').params, share: 0.5 };
    const hotel = { ...typeDefaults('hotel', '5A').params, share: 0.5 };
    const total = dhwLoads([office, hotel], 1000, 60, w.dryBulbC).reduce((a, b) => a + b, 0) / 1000;
    expect(total).toBeCloseTo(500 * office.dhw.annualKWhPerM2 + 500 * hotel.dhw.annualKWhPerM2, 3);
  });
});
