import { describe, expect, it } from 'vitest';

import { buildTypicalYear, chooseMonth, fsDistance, MONTH_START_DAY, rhFromDewPoint, SEAM_HOURS } from '@peasestudio/weather';
import type { WeatherYear } from '@peasestudio/weather';

import { fetchTypicalYear, typicalYears } from '../src/climate/client';
import { boston2024 } from './helpers/fixtures';

const base = boston2024();
/** A stand-in year: Boston 2024 with every dry bulb shifted and the wind scaled. */
const variant = (label: string, dt: number, wind = 1): WeatherYear => ({
  ...base,
  label,
  dryBulbC: base.dryBulbC.map((t) => t + dt),
  dewPointC: base.dewPointC.map((t) => t + dt),
  windMs: base.windMs.map((v) => v * wind),
});

describe('Finkelstein–Schafer statistic (ISO 15927-4 Eqs. 1–2)', () => {
  it('uses J/(n+1) and K/(N+1), summed over the days', () => {
    // Sample 1, 2 → F = 1/3, 2/3. In the long-term set {0,1,2,3} their ranks
    // are 2 and 3 → Φ = 2/5, 3/5. FS = |1/3 − 2/5| + |2/3 − 3/5| = 2/15.
    // (tmygen's K/N form gave 0.125 for the same case.)
    expect(fsDistance([1, 2], [0, 1, 2, 3])).toBeCloseTo(2 / 15, 12);
  });

  it('is zero for a sample identical to its reference, and grows as the sample drifts', () => {
    const ref = [1, 2, 3, 4, 5, 6];
    expect(fsDistance(ref, ref)).toBe(0);
    expect(fsDistance([4, 5, 6], ref)).toBeGreaterThan(fsDistance([2, 4, 6], ref));
  });
});

describe('ISO 15927-4 month selection', () => {
  it('picks the year whose month sits in the middle of the record', () => {
    const years = [-3, -1.5, 0, 1.5, 3].map((dt) => variant(`Y${dt}`, dt));
    for (const m of [1, 7]) expect(chooseMonth(years, m).sourceLabel).toBe('Y0');
  });

  it('breaks a tie on the primary parameters by monthly mean wind, among the best three', () => {
    // Identical temperature, sun and RH: all rank sums tie; the wind decides.
    const years = [variant('calm', 0, 0.5), variant('typical', 0, 1), variant('windy', 0, 1.6)];
    // Long-term mean = (0.5 + 1 + 1.6)/3 ≈ 1.03 × the base: "typical" is closest.
    expect(chooseMonth(years, 3).sourceLabel).toBe('typical');
  });

  it('stitches twelve months into 8760 hours, untouched away from the seams', () => {
    const years = [variant('A', -2), variant('B', 0), variant('C', 2)];
    const t = buildTypicalYear(years, 'test');
    expect(t.year.dryBulbC).toHaveLength(8760);
    expect(t.months).toHaveLength(12);
    const mid = MONTH_START_DAY[6]! * 24 + 15 * 24 + 12; // 16 July, noon
    const src = years[t.months[6]!.index]!;
    expect(t.year.dryBulbC[mid]).toBe(src.dryBulbC[mid]);
    expect(t.year.source).toBe('current');
  });

  it('joins ±8 h at each seam by a straight line, but never interpolates the sun', () => {
    const years = [variant('A', -6), variant('B', 0), variant('C', 6)];
    // Force a jump at the April/May seam by choosing different years: build,
    // then check the ramp wherever two neighbouring months came from different years.
    const t = buildTypicalYear(years, 'test');
    for (let m = 1; m < 12; m++) {
      const seam = MONTH_START_DAY[m]! * 24;
      const a = t.year.dryBulbC[seam - SEAM_HOURS]!;
      const b = t.year.dryBulbC[seam + SEAM_HOURS - 1]!;
      const step = (b - a) / (2 * SEAM_HOURS - 1);
      for (let k = 0; k < 2 * SEAM_HOURS; k++) expect(t.year.dryBulbC[seam - SEAM_HOURS + k]).toBeCloseTo(a + step * k, 9);
      // Irradiance at the seam hours is exactly some source year's, never a ramp.
      for (let h = seam - SEAM_HOURS; h < seam + SEAM_HOURS; h++) {
        expect(years.some((y) => y.ghiWm2[h] === t.year.ghiWm2[h])).toBe(true);
      }
      // Midnight stays dark.
      expect(t.year.ghiWm2[seam]).toBe(0);
      // RH follows the smoothed dry bulb and dew point.
      expect(t.year.relativeHumidityPct[seam]).toBeCloseTo(Math.min(100, rhFromDewPoint(t.year.dryBulbC[seam]!, t.year.dewPointC[seam]!)), 9);
    }
  });

  it('refuses a record of one year', () => {
    expect(() => buildTypicalYear([base], 'x')).toThrow(/two years/);
  });
});

describe('the current weather in the browser', () => {
  it('asks for the last ten whole years, each through the relay', async () => {
    expect(typicalYears(new Date('2026-10-16'))).toEqual([2016, 2017, 2018, 2019, 2020, 2021, 2022, 2023, 2024, 2025]);
    const asked: string[] = [];
    const get = async (path: string) => {
      asked.push(path);
      const year = Number(new URL(path, 'https://x').searchParams.get('year'));
      return { year: variant(`Open-Meteo ERA5, ${year}`, year - 2020), attribution: 'x' };
    };
    const t = await fetchTypicalYear(get, 42.3601, -71.0589, new Date('2026-10-16'));
    expect(asked).toHaveLength(10);
    expect(asked[0]).toBe('/api/weather?lat=42.36&lon=-71.06&year=2016');
    expect(t.year.label).toMatch(/typical year from 2016–2025 \(ISO 15927-4\)/);
    // Shifts run −4…+5 K: the middle of the record is 2020 or 2021.
    expect(t.months.every((c) => /202[01]$/.test(c.sourceLabel))).toBe(true);
  });
});
