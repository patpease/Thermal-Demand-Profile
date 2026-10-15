import { describe, expect, it } from 'vitest';

import { deriveDesignConditions, HOURS_PER_YEAR, humidityRatioFromDewPoint, wetBulb } from '@peasestudio/weather';
import type { WeatherYear } from '@peasestudio/weather';

/** A year whose dry bulb climbs steadily from −20 °C to +40 °C, at a constant dew point. */
function ramp(): WeatherYear {
  const n = HOURS_PER_YEAR;
  const constant = (v: number) => new Array<number>(n).fill(v);
  return {
    source: 'upload',
    label: 'Ramp',
    site: { label: 'Ramp', latitude: 0, longitude: 0, elevation: 0, standardOffsetHours: 0, timeZone: null },
    dryBulbC: Array.from({ length: n }, (_, i) => -20 + (60 * i) / (n - 1)),
    dewPointC: constant(-25),
    relativeHumidityPct: constant(50),
    pressurePa: constant(101325),
    ghiWm2: constant(0),
    dniWm2: constant(0),
    dhiWm2: constant(0),
    windMs: constant(0),
    firstWeekday: 0,
    filled: { dryBulbC: 0, dewPointC: 0, relativeHumidityPct: 0, pressurePa: 0, ghiWm2: 0, dniWm2: 0, dhiWm2: 0, windMs: 0 },
  };
}

const t = (i: number) => -20 + (60 * i) / (HOURS_PER_YEAR - 1);

describe('derived design conditions', () => {
  const d = deriveDesignConditions([ramp()]);

  it('heating 99.6% is the dry bulb the coldest 0.4% of hours fall below', () => {
    expect(d.heating996).toBeCloseTo(t(Math.floor(0.004 * (HOURS_PER_YEAR - 1))), 9);
    expect(d.heating99).toBeCloseTo(t(Math.floor(0.01 * (HOURS_PER_YEAR - 1))), 9);
  });

  it('cooling 0.4% is the dry bulb the hottest 0.4% of hours exceed', () => {
    expect(d.cooling04.dryBulb).toBeCloseTo(t(Math.floor(0.996 * (HOURS_PER_YEAR - 1))), 9);
  });

  it('the coincident wet bulb is the wet bulb of the hours at that dry bulb', () => {
    const tdb = d.cooling04.dryBulb;
    const w = humidityRatioFromDewPoint(-25, 101325);
    // The bin is ±0.5 K around a ramp, so its mean wet bulb is the wet bulb near its centre.
    expect(d.cooling04.wetBulb).toBeCloseTo(wetBulb(tdb, w, 101325), 1);
  });

  it('finds the coldest and hottest months by their mean', () => {
    expect(d.coldestMonth).toBe(1);
    expect(d.hottestMonth).toBe(12);
  });

  it('the mean daily range is each day’s max − min, averaged', () => {
    expect(d.coolingDailyRange).toBeCloseTo((60 * 23) / (HOURS_PER_YEAR - 1), 9);
  });

  it('gives a 0.4% day for every month', () => {
    expect(d.monthly04).toHaveLength(12);
    expect(d.monthly04[11]!.dryBulb).toBeGreaterThan(d.monthly04[0]!.dryBulb);
  });

  it('says it is derived, and never calls itself ASHRAE', () => {
    expect(d.basis).toBe('Derived from Ramp (1 year, 8,760 hours)');
    expect(d.basis).not.toMatch(/ASHRAE/);
  });

  it('pools several years', () => {
    expect(deriveDesignConditions([ramp(), ramp()]).yearsOfRecord).toBe(2);
  });
});
