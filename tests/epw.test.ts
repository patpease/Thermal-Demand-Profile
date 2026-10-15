import { describe, expect, it } from 'vitest';

import { HOURS_PER_YEAR, parseEpw, yearProblems } from '@peasestudio/weather';

import { DESIGN_CONDITIONS_LINE, epw } from './helpers/epw';

describe('EPW → weather year', () => {
  it('reads 8760 hours with every series the engine needs', () => {
    const { year, problems } = parseEpw(epw());
    expect(problems).toEqual([]);
    expect(year).not.toBeNull();
    expect(yearProblems(year!)).toEqual([]);
    expect(year!.dryBulbC).toHaveLength(HOURS_PER_YEAR);
    expect(year!.site).toMatchObject({ latitude: 42.361, longitude: -71.01, standardOffsetHours: -5, elevation: 3.7, timeZone: null });
  });

  it('puts EPW hour 1 (the hour ending 01:00) at index 0', () => {
    const { year } = parseEpw(epw());
    expect(year!.dryBulbC[0]).toBe(0);
    expect(year!.dryBulbC[25]).toBeCloseTo(0.025, 9);
    // GHI is written as hour × 10: hour 1 → 10, hour 13 (the hour ending 13:00) → 130.
    expect(year!.ghiWm2[0]).toBe(10);
    expect(year!.ghiWm2[12]).toBe(130);
  });

  it('reads dew point, RH, pressure, DNI, DHI and wind from their own columns', () => {
    const { year } = parseEpw(epw());
    expect(year!.dewPointC[1000]).toBeCloseTo(1 - 5, 9);
    expect(year!.relativeHumidityPct[0]).toBe(60);
    expect(year!.pressurePa[0]).toBe(101000);
    expect(year!.dniWm2[2]).toBe(60);
    expect(year!.dhiWm2[2]).toBe(15);
    expect(year!.windMs[0]).toBe(4.5);
  });

  it('treats 99.9 as MISSING, not as a 99.9 °C hour — filled between neighbours and counted', () => {
    const { year, problems } = parseEpw(epw({ edits: [[100, 6, '99.9']] }));
    expect(year!.dryBulbC[100]).toBeCloseTo(0.1, 9);
    expect(Math.max(...year!.dryBulbC)).toBeLessThan(10);
    expect(year!.filled.dryBulbC).toBe(1);
    expect(problems.join(' ')).toMatch(/1 missing hours of dryBulbC/);
  });

  it('treats 9999 irradiance and 999 wind as missing', () => {
    const { year } = parseEpw(epw({ edits: [[50, 13, '9999'], [50, 21, '999']] }));
    expect(year!.filled.ghiWm2).toBe(1);
    expect(year!.filled.windMs).toBe(1);
    expect(year!.ghiWm2[50]).toBeLessThan(9999);
  });

  it('completes a missing RH from the dew point before interpolating', () => {
    const { year } = parseEpw(epw({ edits: [[10, 8, '999']] }));
    expect(year!.filled.relativeHumidityPct).toBe(0);
    expect(year!.relativeHumidityPct[10]).toBeGreaterThan(0);
  });

  it('refuses a file missing more than 5% of a series rather than inventing it', () => {
    const edits = Array.from({ length: 500 }, (_, i) => [i, 6, '99.9'] as const);
    const { year, problems } = parseEpw(epw({ edits }));
    expect(year).toBeNull();
    expect(problems.at(-1)).toMatch(/more than 5%/);
  });

  it('drops 29 February from a leap-year file', () => {
    const { year, problems } = parseEpw(epw({ leap: true }));
    expect(year!.dryBulbC).toHaveLength(HOURS_PER_YEAR);
    expect(Math.min(...year!.dryBulbC)).toBeGreaterThan(-50);
    expect(year!.dryBulbC[59 * 24]).toBeCloseTo((59 * 24) / 1000, 9);
    expect(problems.join(' ')).toMatch(/29 February/);
  });

  it('takes the first weekday from DATA PERIODS, in ISO order', () => {
    expect(parseEpw(epw({ startWeekday: 'Sunday' })).year!.firstWeekday).toBe(6);
    expect(parseEpw(epw({ startWeekday: 'Monday' })).year!.firstWeekday).toBe(0);
  });

  it('refuses rows out of time order', () => {
    const swapped = epw({ rows: (r) => [r[1]!, r[0]!, ...r.slice(2)] });
    expect(parseEpw(swapped).year).toBeNull();
  });

  it('refuses a short file and a file that is not an EPW', () => {
    expect(parseEpw(epw({ rows: (r) => r.slice(0, 8000) })).year).toBeNull();
    expect(parseEpw('hello').problems[0]).toMatch(/LOCATION/);
  });

  it('reads the published design conditions from the header, with their source', () => {
    const dc = parseEpw(epw({ designConditions: DESIGN_CONDITIONS_LINE })).designConditions;
    expect(dc).toEqual({
      source: '2025 ASHRAE Handbook -- Fundamentals - Chapter 14 Climatic Design Information',
      coldestMonth: 1,
      heating996: -13.1,
      heating99: -10.2,
      hottestMonth: 7,
      coolingDailyRange: 8,
      cooling04: { dryBulb: 32.8, wetBulb: 22.9 },
      cooling1: { dryBulb: 31.1, wetBulb: 22.1 },
      cooling2: { dryBulb: 29.2, wetBulb: 21.2 },
    });
    expect(parseEpw(epw()).designConditions).toBeNull();
  });

  it('reads the ground temperatures by depth', () => {
    const g = parseEpw(epw()).groundTemperatures;
    expect(g.map((x) => x.depth)).toEqual([0.5, 2]);
    expect(g[0]!.monthly).toHaveLength(12);
    expect(g[1]!.monthly[7]).toBe(19.67);
  });
});
