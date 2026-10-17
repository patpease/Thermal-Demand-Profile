import { describe, expect, it } from 'vitest';

import { HOURS_PER_YEAR, isAllowedHost } from '@peasestudio/weather';
import type { GeocodeMatch } from '@peasestudio/weather';

import { geocodeCacheKey, handleGeocode, handleWeather, parseWeatherRequest, rankMatches, weatherCacheKey } from '../src/climate/relay';
import type { Fetcher, RelayResult } from '../src/climate/relay';
import { archive } from './helpers/archive';

const TODAY = new Date('2026-10-15T12:00:00Z');

/** A fetcher that records what it was asked for and answers with `body`. */
function fake(body: unknown, status = 200) {
  const asked: string[] = [];
  const fetcher: Fetcher = async (url) => {
    asked.push(url);
    return { ok: status >= 200 && status < 300, status, json: async () => body };
  };
  return { fetcher, asked };
}

const params = (q: Record<string, string>) => new URLSearchParams(q);
const message = (r: RelayResult) => (r.body as { message: string }).message;

describe('the weather year', () => {
  it('answers 8760 hours from the archive and caches for a month', async () => {
    const { fetcher, asked } = fake(archive({ year: 2025, timezone: 'America/New_York', appliedOffset: -14400 }));
    const r = await handleWeather(params({ lat: '42.3601', lon: '-71.0589' }), fetcher, TODAY);
    expect(r.status).toBe(200);
    const year = (r.body as { year: { dryBulbC: number[]; label: string } }).year;
    expect(year.dryBulbC).toHaveLength(HOURS_PER_YEAR);
    expect(year.label).toBe('Open-Meteo ERA5, 2025');
    expect(r.cacheSeconds).toBe(30 * 86400);
    expect(isAllowedHost(new URL(asked[0]!).hostname)).toBe(true);
  });

  it('defaults to the last complete year and refuses the current one', () => {
    expect(parseWeatherRequest(params({ lat: '1', lon: '1' }), TODAY)).toMatchObject({ year: 2025 });
    expect(parseWeatherRequest(params({ lat: '1', lon: '1', year: '2026' }), TODAY)).toMatchObject({ status: 400 });
    expect(parseWeatherRequest(params({ lat: '1', lon: '1', year: '1939' }), TODAY)).toMatchObject({ status: 400 });
    expect(parseWeatherRequest(params({ lat: '1', lon: '1', year: '1940' }), TODAY)).toMatchObject({ year: 1940 });
  });

  it('refuses coordinates that are not on Earth, or not given', () => {
    expect(parseWeatherRequest(params({ lat: '91', lon: '0' }), TODAY)).toMatchObject({ status: 400 });
    expect(parseWeatherRequest(params({ lon: '0' }), TODAY)).toMatchObject({ status: 400 });
  });

  it('shares one cache entry between neighbours within ~1 km', () => {
    const a = parseWeatherRequest(params({ lat: '42.3601', lon: '-71.0589', year: '2024' }), TODAY);
    const b = parseWeatherRequest(params({ lat: '42.3612', lon: '-71.0571', year: '2024' }), TODAY);
    expect(weatherCacheKey(a as never)).toBe(weatherCacheKey(b as never));
    expect(weatherCacheKey(a as never)).toBe('weather|1|42.36|-71.06|2024');
  });

  it('names the free-tier limit, and offers the EPW way round any failure', async () => {
    const limited = await handleWeather(params({ lat: '1', lon: '1' }), fake({}, 429).fetcher, TODAY);
    expect(limited.status).toBe(503);
    const down = await handleWeather(params({ lat: '1', lon: '1' }), async () => { throw new Error('offline'); }, TODAY);
    expect(down.status).toBe(504);
    expect(message(down)).toMatch(/EPW/);
  });

  it('turns an archive answer it cannot read into a 502, never a made-up year', async () => {
    const r = await handleWeather(params({ lat: '1', lon: '1' }), fake({ hourly: {} }).fetcher, TODAY);
    expect(r.status).toBe(502);
    expect(r.cacheSeconds).toBeUndefined();
  });
});

describe('the place search', () => {
  const boston = (admin1: string, country = 'United States', code = 'US') =>
    ({ name: 'Boston', admin1, country, country_code: code, latitude: 1, longitude: 1, timezone: 'America/New_York' });

  it('sends only the place name to the geocoder', async () => {
    const { fetcher, asked } = fake({ results: [] });
    await handleGeocode(params({ q: 'Boston,  Massachusetts' }), fetcher);
    expect(new URL(asked[0]!).searchParams.get('name')).toBe('Boston');
  });

  it('ranks matches naming the state first, and keeps the rest as alternatives', async () => {
    const { fetcher } = fake({ results: [boston('England', 'United Kingdom', 'GB'), boston('Massachusetts'), boston('Georgia')] });
    const r = await handleGeocode(params({ q: 'Boston, Massachusetts' }), fetcher);
    const matches = (r.body as { matches: GeocodeMatch[] }).matches;
    expect(matches.map((m) => m.admin1)).toEqual(['Massachusetts', 'England', 'Georgia']);
  });

  it('ranks by country code too, stably', () => {
    const m = (admin1: string, countryCode: string) => ({ admin1, admin2: '', countryCode, country: '', name: 'x', label: admin1, latitude: 0, longitude: 0, elevation: 0, timeZone: 'UTC' });
    expect(rankMatches([m('A', 'GB'), m('B', 'US'), m('C', 'US')], ['US']).map((x) => x.admin1)).toEqual(['B', 'C', 'A']);
  });

  it('refuses an empty query and keys the cache case-insensitively', async () => {
    expect((await handleGeocode(params({ q: ' ' }), fake({}).fetcher)).status).toBe(400);
    expect(geocodeCacheKey('Boston')).toBe(geocodeCacheKey('boston'));
  });
});
