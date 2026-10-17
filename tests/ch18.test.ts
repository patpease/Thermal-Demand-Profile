import { describe, expect, it } from 'vitest';

import { exteriorRtf, interiorRtf, NONSOLAR_COLUMNS, SOLAR_COLUMNS } from '../src/engine/rts/ch18';

describe('Ch. 18 Tables 19 and 20, as transcribed', () => {
  it('has the printed shape: 24 hours, 24 nonsolar and 18 solar columns', () => {
    expect(NONSOLAR_COLUMNS).toHaveLength(24);
    expect(SOLAR_COLUMNS).toHaveLength(18);
    for (const c of [...NONSOLAR_COLUMNS, ...SOLAR_COLUMNS]) expect(c).toHaveLength(24);
  });

  it('every column sums to the page\'s 100', () => {
    NONSOLAR_COLUMNS.forEach((c, i) => expect([`T19 col ${i + 1}`, c.reduce((a, b) => a + b, 0)]).toEqual([`T19 col ${i + 1}`, 100]));
    SOLAR_COLUMNS.forEach((c, i) => expect([`T20 col ${i + 1}`, c.reduce((a, b) => a + b, 0)]).toEqual([`T20 col ${i + 1}`, 100]));
  });

  it('reads the columns the page heads them with', () => {
    expect(exteriorRtf('light', 'carpet', 10).nonsolar[0]).toBe(0.47);
    expect(exteriorRtf('medium', 'no-carpet', 90).nonsolar[0]).toBe(0.35);
    expect(exteriorRtf('heavy', 'no-carpet', 90).solar[0]).toBe(0.28);
    expect(exteriorRtf('medium', 'carpet', 50).solar[0]).toBe(0.54);
    expect(interiorRtf('heavy', 'no-carpet')[0]).toBe(0.21);
    expect(interiorRtf('light', 'no-carpet')[1]).toBe(0.2);
  });
});
