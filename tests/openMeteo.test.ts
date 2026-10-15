import { describe, expect, it } from 'vitest';

import { archiveUrl, HOURS_PER_YEAR, isAllowedHost, matchesFromGeocode, roundForWire, standardOffsetSeconds, WeatherDataError, yearFromArchive } from '@peasestudio/weather';

import { archive } from './helpers/archive';

const boston = (appliedOffset: number) =>
  yearFromArchive(archive({ year: 2023, timezone: 'America/New_York', appliedOffset }), { year: 2023, label: 'Boston' });

describe('the archive request', () => {
  it('asks for a day either side, every series, metres per second, and the zone', () => {
    const url = new URL(archiveUrl(42.3601, -71.0589, 2024));
    expect(url.hostname).toBe('archive-api.open-meteo.com');
    expect(url.searchParams.get('latitude')).toBe('42.36');
    expect(url.searchParams.get('start_date')).toBe('2023-12-31');
    expect(url.searchParams.get('end_date')).toBe('2025-01-01');
    expect(url.searchParams.get('hourly')).toContain('direct_normal_irradiance');
    expect(url.searchParams.get('wind_speed_unit')).toBe('ms');
    expect(url.searchParams.get('timezone')).toBe('auto');
  });

  it('pins hosts exactly, never by suffix', () => {
    expect(isAllowedHost('archive-api.open-meteo.com')).toBe(true);
    expect(isAllowedHost('ARCHIVE-API.open-meteo.com')).toBe(true);
    expect(isAllowedHost('archive-api.open-meteo.com.example.com')).toBe(false);
    expect(isAllowedHost('open-meteo.com')).toBe(false);
  });
});

describe('the clock', () => {
  it('uses the standard offset in both hemispheres and without DST', () => {
    expect(standardOffsetSeconds('America/New_York')).toBe(-5 * 3600);
    expect(standardOffsetSeconds('Australia/Sydney')).toBe(10 * 3600);
    expect(standardOffsetSeconds('Asia/Kolkata')).toBe(5.5 * 3600);
    expect(standardOffsetSeconds('UTC')).toBe(0);
  });

  it('index 0 is the hour ENDING 01:00 local standard time (06:00 UTC in Boston)', () => {
    // Values are UTC hours since 1 January 00:00 UTC.
    expect(boston(-18000).dryBulbC[0]).toBe(6);
  });

  it('gives the same year whichever offset the service happened to apply', () => {
    // −4 h is what comes back for a winter range requested in summer.
    expect(boston(-14400).dryBulbC).toEqual(boston(-18000).dryBulbC);
    expect(boston(0).dryBulbC).toEqual(boston(-18000).dryBulbC);
  });

  it('stays on standard time through the summer — no daylight-saving jump', () => {
    const y = boston(-14400);
    const steps = y.dryBulbC.slice(1).map((v, i) => v - y.dryBulbC[i]!);
    expect(new Set(steps)).toEqual(new Set([1]));
  });

  it('drops 29 February by local date in a leap year', () => {
    const y = yearFromArchive(archive({ year: 2024, timezone: 'America/New_York', appliedOffset: -18000 }), { year: 2024, label: 'Boston' });
    expect(y.dryBulbC).toHaveLength(HOURS_PER_YEAR);
    // Index 59 × 24 is 1 March, hour ending 01:00 local = 06:00 UTC on day 60.
    expect(y.dryBulbC[59 * 24]).toBe(60 * 24 + 6);
    expect(y.firstWeekday).toBe(0); // 1 January 2024 was a Monday
  });

  it('works east of Greenwich: Sydney, standard +10', () => {
    const y = yearFromArchive(archive({ year: 2023, timezone: 'Australia/Sydney', appliedOffset: 11 * 3600 }), { year: 2023, label: 'Sydney' });
    // Local standard 01:00 on 1 January is 15:00 UTC on 31 December: hour −9.
    expect(y.dryBulbC[0]).toBe(-9);
    expect(y.site.standardOffsetHours).toBe(10);
  });

  it('converts hPa to Pa', () => {
    expect(boston(-18000).pressurePa[0]).toBe(100000);
  });
});

describe('gaps and failures', () => {
  it('fills a short gap between its neighbours and counts it', () => {
    const json = archive({ year: 2023, timezone: 'America/New_York', appliedOffset: -18000, blank: (h, v) => v === 'temperature_2m' && h === 106 });
    const y = yearFromArchive(json, { year: 2023, label: 'Boston' });
    expect(y.dryBulbC[100]).toBe(106);
    expect(y.filled.dryBulbC).toBe(1);
  });

  it('refuses a year missing more than 2% of a series', () => {
    const json = archive({ year: 2023, timezone: 'America/New_York', appliedOffset: -18000, blank: (h, v) => v === 'shortwave_radiation' && h < 400 });
    expect(() => yearFromArchive(json, { year: 2023, label: 'Boston' })).toThrow(WeatherDataError);
  });

  it('refuses an answer that does not name its time zone', () => {
    const json = { ...archive({ year: 2023, timezone: 'America/New_York', appliedOffset: -18000 }), timezone: undefined };
    expect(() => yearFromArchive(json, { year: 2023, label: 'x' })).toThrow(/time zone/);
  });

  it('rounds for the wire without moving a value by more than half a step', () => {
    const y = boston(-18000);
    const r = roundForWire({ ...y, dryBulbC: y.dryBulbC.map((v) => v + 0.04) });
    expect(Math.abs(r.dryBulbC[3]! - y.dryBulbC[3]!)).toBeLessThanOrEqual(0.05);
  });
});

describe('the geocoder', () => {
  it('labels each match with its state and country and drops one with no time zone', () => {
    const matches = matchesFromGeocode({
      results: [
        { name: 'Boston', admin1: 'Massachusetts', country: 'United States', country_code: 'US', latitude: 42.36, longitude: -71.06, elevation: 38, timezone: 'America/New_York' },
        { name: 'Boston', admin1: 'England', country: 'United Kingdom', country_code: 'GB', latitude: 52.97, longitude: -0.02, timezone: 'Europe/London' },
        { name: 'Nowhere', latitude: 1, longitude: 1 },
      ],
    });
    expect(matches.map((m) => m.label)).toEqual(['Boston, Massachusetts, United States', 'Boston, England, United Kingdom']);
    expect(matches[0]!.timeZone).toBe('America/New_York');
  });

  it('answers an empty list, not an error, when nothing matches', () => {
    expect(matchesFromGeocode({})).toEqual([]);
  });
});
