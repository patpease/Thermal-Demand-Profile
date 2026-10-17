/**
 * The weather relay: all of the judgement, none of the plumbing.
 *
 *   GET /api/geocode?q=                 Open-Meteo geocoder → matches, best first
 *   GET /api/weather?lat=&lon=[&year=]  Open-Meteo archive  → one weather year
 *
 * `worker/handler.ts` and the Vite dev middleware are adapters over this file,
 * each holding the one function in its runtime that can reach the network, so
 * the logic running at the edge is the logic exercised locally.
 *
 * Why relay at all, when Open-Meteo sends CORS headers: a CSP with
 * `connect-src 'self'` and no weather origin; an edge cache shared by everyone
 * asking about the same place; and (phase 05) the ten-year typical year built
 * server-side, so ten years of hourly archive never cross the wire.
 */
import {
  archiveUrl,
  ATTRIBUTION,
  FIRST_ARCHIVE_YEAR,
  geocodeUrl,
  lastCompleteYear,
  matchesFromGeocode,
  roundForWire,
  WeatherDataError,
  yearFromArchive,
} from '@peasestudio/weather';
import type { GeocodeMatch, WeatherYear } from '@peasestudio/weather';

export const PATHS = {
  geocode: '/api/geocode',
  weather: '/api/weather',
} as const;

/** Bump to invalidate every cached answer when a derivation changes. */
export const RELAY_VERSION = '1';
/** Geocode answers alone: 2 carries the US county (admin2) for the published zone. */
export const GEOCODE_VERSION = '2';

const DAY = 86400;
/**
 * ERA5's preliminary data (ERA5T) is replaced by the final product two to
 * three months behind real time, so a recent year can still move. A month
 * keeps the edge cache useful without holding a revised year for long.
 */
export const CACHE_SECONDS = { geocode: 30 * DAY, weather: 30 * DAY } as const;

export interface RelayResult {
  readonly status: number;
  readonly body: unknown;
  /** Seconds the edge may cache a success. */
  readonly cacheSeconds?: number;
}

/** The one network call each adapter owns. */
export type Fetcher = (url: string) => Promise<{ ok: boolean; status: number; json: () => Promise<unknown> }>;

const problem = (status: number, message: string): RelayResult => ({ status, body: { message } });

export function isRelayResult(value: unknown): value is RelayResult {
  return typeof value === 'object' && value !== null && 'status' in value && 'body' in value;
}

/** ~1.1 km: far finer than ERA5's grid, coarse enough that neighbours share. */
export const round2 = (x: number): number => Math.round(x * 100) / 100;

// -------------------------------------------------------------------- geocode

export interface GeocodePayload {
  readonly matches: readonly GeocodeMatch[];
  readonly attribution: string;
}

export function geocodeQuery(params: URLSearchParams): string | RelayResult {
  const q = (params.get('q') ?? '').trim().replace(/\s+/g, ' ');
  if (q.length < 2) return problem(400, 'Type a city, and a state or country: "Boston, Massachusetts".');
  if (q.length > 100) return problem(400, 'That is longer than any place name.');
  return q;
}

export function geocodeCacheKey(q: string): string {
  return `geocode|${RELAY_VERSION}.${GEOCODE_VERSION}|${q.toLowerCase()}`;
}

/**
 * Open-Meteo's geocoder searches by place NAME: "Boston, Massachusetts" is
 * sent as "Boston", and the rest ranks the answers here — the state or
 * country named first. The full list still goes back: the caller shows the
 * match and offers the alternatives.
 */
export async function handleGeocode(params: URLSearchParams, fetcher: Fetcher): Promise<RelayResult> {
  const q = geocodeQuery(params);
  if (isRelayResult(q)) return q;
  const [name = q, ...qualifiers] = q.split(',').map((s) => s.trim()).filter(Boolean);
  try {
    const response = await fetcher(geocodeUrl(name));
    if (!response.ok) return problem(502, `The place search returned ${response.status}. Try again shortly.`);
    const matches = rankMatches(matchesFromGeocode(await response.json()), qualifiers);
    // An empty list is an answer, not an error: "no such place" is said plainly.
    return { status: 200, body: { matches, attribution: ATTRIBUTION } satisfies GeocodePayload, cacheSeconds: CACHE_SECONDS.geocode };
  } catch {
    return problem(504, 'The place search could not be reached.');
  }
}

/** Stable: matches naming a qualifier (state, country, code) move to the front, in their own order. */
export function rankMatches(matches: readonly GeocodeMatch[], qualifiers: readonly string[]): GeocodeMatch[] {
  if (qualifiers.length === 0) return [...matches];
  const wanted = qualifiers.map((s) => s.toLowerCase());
  const hits = (m: GeocodeMatch) =>
    wanted.filter((w) => [m.admin1, m.country, m.countryCode].some((field) => field.toLowerCase() === w || (w.length > 3 && field.toLowerCase().startsWith(w)))).length;
  return matches
    .map((m, i) => ({ m, i, score: hits(m) }))
    .sort((a, b) => b.score - a.score || a.i - b.i)
    .map(({ m }) => m);
}

// -------------------------------------------------------------------- weather

export interface WeatherRequest {
  readonly latitude: number;
  readonly longitude: number;
  readonly year: number;
}

export interface WeatherPayload {
  readonly year: WeatherYear;
  readonly attribution: string;
}

export function parseWeatherRequest(params: URLSearchParams, today = new Date()): WeatherRequest | RelayResult {
  const latitude = Number(params.get('lat'));
  const longitude = Number(params.get('lon'));
  if (params.get('lat') === null || !Number.isFinite(latitude) || Math.abs(latitude) > 90) return problem(400, 'Give a latitude between −90 and 90.');
  if (params.get('lon') === null || !Number.isFinite(longitude) || Math.abs(longitude) > 180) return problem(400, 'Give a longitude between −180 and 180.');
  const last = lastCompleteYear(today);
  const asked = params.get('year');
  const year = asked === null ? last : Number(asked);
  if (!Number.isInteger(year) || year < FIRST_ARCHIVE_YEAR || year > last) {
    return problem(400, `Pick a whole year from ${FIRST_ARCHIVE_YEAR} to ${last}.`);
  }
  return { latitude: round2(latitude), longitude: round2(longitude), year };
}

export function weatherCacheKey(request: WeatherRequest): string {
  return `weather|${RELAY_VERSION}|${request.latitude.toFixed(2)}|${request.longitude.toFixed(2)}|${request.year}`;
}

/**
 * One calendar year of hourly archive, on local standard time, 8760 hours.
 * The site label is the coordinates: the browser knows the place name it
 * searched for, and a label in a shared cache entry would be one person's.
 */
export async function handleWeather(params: URLSearchParams, fetcher: Fetcher, today = new Date()): Promise<RelayResult> {
  const request = parseWeatherRequest(params, today);
  if (isRelayResult(request)) return request;

  let json: unknown;
  try {
    const response = await fetcher(archiveUrl(request.latitude, request.longitude, request.year));
    if (response.status === 429) return problem(503, 'The weather service is at its limit for now. Try again later, or drop in an EPW file.');
    if (!response.ok) return problem(502, `The weather service returned ${response.status}. Try again shortly, or drop in an EPW file.`);
    json = await response.json();
  } catch {
    return problem(504, 'The weather service could not be reached. Try again, or drop in an EPW file.');
  }

  try {
    const year = yearFromArchive(json, {
      year: request.year,
      label: `${request.latitude.toFixed(2)}, ${request.longitude.toFixed(2)}`,
      source: 'actual',
    });
    return { status: 200, body: { year: roundForWire(year), attribution: ATTRIBUTION } satisfies WeatherPayload, cacheSeconds: CACHE_SECONDS.weather };
  } catch (error) {
    if (error instanceof WeatherDataError) return problem(502, error.message);
    return problem(500, 'The weather record could not be read.');
  }
}
