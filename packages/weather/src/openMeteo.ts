/**
 * Open-Meteo: the requests, and turning an answer into a weather year.
 *
 * No fetching here. This is the judgement (URLs, host pinning, the clock,
 * validation); the relay in `src/climate/relay.ts` and the adapters around it
 * hold the one function per runtime that reaches the network.
 *
 * Data: ERA5 reanalysis via Open-Meteo, CC BY 4.0 (`ATTRIBUTION`).
 */
import { dewPointFromRh } from './psychro.ts';
import { fillGaps, firstWeekdayOf, HOURS_PER_YEAR, isLeapYear, SERIES } from './year.ts';
import type { SeriesName, WeatherSite, WeatherSourceKind, WeatherYear } from './year.ts';

export const ARCHIVE_ENDPOINT = 'https://archive-api.open-meteo.com/v1/archive';
export const GEOCODE_ENDPOINT = 'https://geocoding-api.open-meteo.com/v1/search';

export const ATTRIBUTION = 'Weather data by Open-Meteo.com (ERA5, Copernicus), CC BY 4.0';

/** Hosts the relay may fetch. Exact matches, never suffixes. */
export const ALLOWED_HOSTS = Object.freeze(['archive-api.open-meteo.com', 'geocoding-api.open-meteo.com']);

/**
 * Exact host match. `open-meteo.com.example.com` ends with an allowed string,
 * so a suffix test would let a caller choose the origin our own domain
 * fetches from — an open proxy.
 */
export function isAllowedHost(hostname: string): boolean {
  return ALLOWED_HOSTS.includes(hostname.toLowerCase());
}

/** The archive starts in 1940 (ERA5). */
export const FIRST_ARCHIVE_YEAR = 1940;

/** The last whole calendar year: the archive lags real time by days. */
export function lastCompleteYear(today = new Date()): number {
  return today.getUTCFullYear() - 1;
}

// ------------------------------------------------------------------ the clock

/**
 * The STANDARD (non-DST) UTC offset of an IANA zone, seconds: the smaller of
 * its January and July offsets, which is right in both hemispheres and for
 * zones without DST. From heat-balance-studio.
 */
const offsetCache = new Map<string, number>();

export function standardOffsetSeconds(timeZone: string): number {
  // Two Intl formatters per call cost a millisecond; a zone never moves.
  const hit = offsetCache.get(timeZone);
  if (hit !== undefined) return hit;
  const offsetAt = (iso: string): number => {
    const parts = new Intl.DateTimeFormat('en-US', { timeZone, timeZoneName: 'longOffset' }).formatToParts(new Date(iso));
    const name = parts.find((p) => p.type === 'timeZoneName')?.value ?? 'GMT+00:00';
    const m = /GMT([+-])(\d{2}):(\d{2})/.exec(name);
    if (!m) return 0; // "GMT" alone is UTC.
    return (m[1] === '-' ? -1 : 1) * (Number(m[2]) * 3600 + Number(m[3]) * 60);
  };
  const offset = Math.min(offsetAt('2024-01-15T12:00:00Z'), offsetAt('2024-07-15T12:00:00Z'));
  offsetCache.set(timeZone, offset);
  return offset;
}

// -------------------------------------------------------------------- the year

/** The hourly variables asked for, in the order the year is built from. */
export const ARCHIVE_HOURLY = Object.freeze([
  'temperature_2m',
  'dew_point_2m',
  'relative_humidity_2m',
  'surface_pressure',
  'shortwave_radiation',
  'direct_normal_irradiance',
  'diffuse_radiation',
  'wind_speed_10m',
]);

/**
 * One calendar year with a day either side.
 *
 * **Open-Meteo applies ONE fixed UTC offset to a whole response — whichever
 * is in force when the request is made**, so a January asked for in July
 * comes back labelled in daylight time and every winter hour is an hour late
 * (Heat Balance Studio's finding). `timezone=auto` is asked for anyway: it is
 * how a site given only as lat/lon learns its IANA zone. The labels are then
 * taken back to UTC with the response's own `utc_offset_seconds` and on to the
 * zone's STANDARD time in `yearFromArchive`, so the answer is the same
 * whatever month the tool is used in. The spare day each side covers any
 * offset.
 */
export function archiveUrl(latitude: number, longitude: number, year: number): string {
  const url = new URL(ARCHIVE_ENDPOINT);
  url.searchParams.set('latitude', latitude.toFixed(2));
  url.searchParams.set('longitude', longitude.toFixed(2));
  url.searchParams.set('start_date', `${year - 1}-12-31`);
  url.searchParams.set('end_date', `${year + 1}-01-01`);
  url.searchParams.set('hourly', ARCHIVE_HOURLY.join(','));
  url.searchParams.set('timezone', 'auto');
  url.searchParams.set('wind_speed_unit', 'ms');
  url.searchParams.set('temperature_unit', 'celsius');
  return url.toString();
}

export class WeatherDataError extends Error {}

export interface ArchiveYearOptions {
  readonly year: number;
  readonly label: string;
  readonly source?: WeatherSourceKind;
}

/** More missing than this in any series and the year is refused. */
export const ARCHIVE_MAX_FILLED_SHARE = 0.02;

/**
 * An archive answer → a weather year in local standard time.
 *
 * Labels are local at the response's single applied offset, so
 * UTC = label − utc_offset_seconds for every hour. Index i (the interval [i, i+1) local standard, see year.ts) reads the stamp
 * at its END: UTC = local 1 January 00:00 + (i + 1) h − standard offset. That
 * stamp's temperature is instantaneous and its radiation the mean of the
 * preceding hour — exactly the interval. 29 February is skipped by local date.
 */
export function yearFromArchive(json: unknown, options: ArchiveYearOptions): WeatherYear {
  const j = json as { latitude?: unknown; longitude?: unknown; elevation?: unknown; timezone?: unknown; utc_offset_seconds?: unknown; hourly?: Record<string, unknown> };
  const hourly = j.hourly;
  const time = hourly?.['time'];
  if (!hourly || !Array.isArray(time) || time.length === 0) throw new WeatherDataError('The weather service returned no hourly data.');
  const applied = j.utc_offset_seconds;
  const timeZone = typeof j.timezone === 'string' ? j.timezone : '';
  if (typeof applied !== 'number' || !isTimeZone(timeZone)) throw new WeatherDataError('The weather service did not say which time zone it answered in.');
  for (const name of ARCHIVE_HOURLY) {
    const s = hourly[name];
    if (!Array.isArray(s) || s.length !== time.length) throw new WeatherDataError(`The weather service returned no ${name}.`);
  }

  // The archive answers one stamp per hour, in order. Parse the first and the
  // last and check the count between them; then an hour's position is
  // arithmetic, not 8,800 Date.parse calls — which alone were most of a free
  // Worker's 10 ms of CPU.
  const at = (k: number) => (typeof time[k] === 'string' ? Date.parse(`${time[k] as string}:00Z`) - applied * 1000 : NaN);
  const t0 = at(0);
  const tN = at(time.length - 1);
  if (!Number.isFinite(t0) || tN - t0 !== (time.length - 1) * 3600_000) {
    throw new WeatherDataError('The weather service returned hours that are not one apart.');
  }
  const indexOf = (utc: number): number | undefined => {
    const k = (utc - t0) / 3600_000;
    return k >= 0 && k < time.length ? k : undefined;
  };

  const offset = standardOffsetSeconds(timeZone);
  const startUtc = Date.UTC(options.year, 0, 1) - offset * 1000;
  const leap = isLeapYear(options.year);

  // Each source series once, then a plain indexed loop: 8,760 hours × 8
  // series is the whole cost of this function.
  const columns: [SeriesName, unknown[], number][] = [
    ['dryBulbC', hourly['temperature_2m'] as unknown[], 1],
    ['dewPointC', hourly['dew_point_2m'] as unknown[], 1],
    ['relativeHumidityPct', hourly['relative_humidity_2m'] as unknown[], 1],
    ['pressurePa', hourly['surface_pressure'] as unknown[], 100], // hPa → Pa
    ['ghiWm2', hourly['shortwave_radiation'] as unknown[], 1],
    ['dniWm2', hourly['direct_normal_irradiance'] as unknown[], 1],
    ['dhiWm2', hourly['diffuse_radiation'] as unknown[], 1],
    ['windMs', hourly['wind_speed_10m'] as unknown[], 1],
  ];
  // Which archive row each hour reads, once; then one tight loop per series.
  const rows = new Int32Array(HOURS_PER_YEAR);
  const total = leap ? 8784 : 8760;
  for (let i = 0, row = 0; i < total; i++) {
    if (leap && i >= 59 * 24 && i < 60 * 24) continue; // 29 February, local date
    rows[row++] = indexOf(startUtc + (i + 1) * 3600_000) ?? -1;
  }
  const out = {} as Record<SeriesName, number[]>;
  for (const [name, src, scale] of columns) {
    const series = new Array<number>(HOURS_PER_YEAR);
    for (let h = 0; h < HOURS_PER_YEAR; h++) {
      const k = rows[h]!;
      const v = k < 0 ? null : src[k];
      series[h] = typeof v === 'number' && Number.isFinite(v) ? v * scale : NaN;
    }
    out[name] = series;
  }

  // A dew point is completed from RH where only that is missing.
  for (let i = 0; i < HOURS_PER_YEAR; i++) {
    if (!Number.isFinite(out.dewPointC[i]!) && Number.isFinite(out.dryBulbC[i]!) && Number.isFinite(out.relativeHumidityPct[i]!)) {
      out.dewPointC[i] = dewPointFromRh(out.dryBulbC[i]!, out.relativeHumidityPct[i]!);
    }
  }

  const filled = {} as Record<SeriesName, number>;
  for (const name of SERIES) {
    if (out[name].every((v) => !Number.isFinite(v))) throw new WeatherDataError(`The weather service returned no usable ${name}.`);
    filled[name] = fillGaps(out[name]);
    if (filled[name] > ARCHIVE_MAX_FILLED_SHARE * HOURS_PER_YEAR) {
      throw new WeatherDataError(`The weather service is missing ${filled[name]} hours of ${name} for ${options.year}.`);
    }
  }

  const site: WeatherSite = {
    label: options.label,
    latitude: typeof j.latitude === 'number' ? j.latitude : NaN,
    longitude: typeof j.longitude === 'number' ? j.longitude : NaN,
    elevation: typeof j.elevation === 'number' ? j.elevation : 0,
    standardOffsetHours: offset / 3600,
    timeZone,
  };

  return {
    source: options.source ?? 'actual',
    label: `Open-Meteo ERA5, ${options.year}`,
    site,
    ...out,
    firstWeekday: firstWeekdayOf(options.year),
    filled,
  };
}

/**
 * Round a year for the wire: ~0.1 K, 1%, 10 Pa, 1 W/m², 0.1 m/s. Well inside
 * the reanalysis's own precision, and it roughly halves the JSON.
 */
export function roundForWire(year: WeatherYear): WeatherYear {
  // Divide by a power of ten rather than multiply by a step, so 0.1-steps
  // print as 21.3, not 21.300000000000001; no toFixed in the loop (it was a
  // third of the relay's CPU).
  const r = (xs: readonly number[], step: number) => {
    const out = new Array<number>(xs.length);
    if (step < 1) {
      const k = Math.round(1 / step);
      for (let i = 0; i < xs.length; i++) out[i] = Math.round(xs[i]! * k) / k;
    } else {
      for (let i = 0; i < xs.length; i++) out[i] = Math.round(xs[i]! / step) * step;
    }
    return out;
  };
  return {
    ...year,
    dryBulbC: r(year.dryBulbC, 0.1),
    dewPointC: r(year.dewPointC, 0.1),
    relativeHumidityPct: r(year.relativeHumidityPct, 1),
    pressurePa: r(year.pressurePa, 10),
    ghiWm2: r(year.ghiWm2, 1),
    dniWm2: r(year.dniWm2, 1),
    dhiWm2: r(year.dhiWm2, 1),
    windMs: r(year.windMs, 0.1),
  };
}

// ------------------------------------------------------------------ geocoding

export function geocodeUrl(query: string, count = 10): string {
  const url = new URL(GEOCODE_ENDPOINT);
  url.searchParams.set('name', query);
  url.searchParams.set('count', String(count));
  url.searchParams.set('language', 'en');
  url.searchParams.set('format', 'json');
  return url.toString();
}

export interface GeocodeMatch {
  /** "Boston, Massachusetts, United States". */
  readonly label: string;
  readonly name: string;
  readonly admin1: string;
  /** The county in the US ("Suffolk County"); empty where the geocoder gives none. */
  readonly admin2: string;
  readonly country: string;
  readonly countryCode: string;
  readonly latitude: number;
  readonly longitude: number;
  readonly elevation: number;
  readonly timeZone: string;
}

/**
 * Geocoder results, best first. **The caller shows the match and offers the
 * alternatives — never takes the first silently.** The geocoder is fuzzy:
 * "Boston, Massachusetts" returns Boston and then Pittsfield. The first is
 * reliably right, which is exactly what makes silent selection dangerous: a
 * profile for the wrong town never announces itself.
 *
 * A result without a time zone is dropped: without one the year cannot be put
 * on local standard time, and a guessed zone shifts every hour.
 */
export function matchesFromGeocode(response: unknown): GeocodeMatch[] {
  const results = (response as { results?: unknown })?.results;
  if (!Array.isArray(results)) return [];
  const out: GeocodeMatch[] = [];
  for (const raw of results) {
    const r = raw as Record<string, unknown>;
    const str = (k: string) => (typeof r[k] === 'string' ? (r[k] as string) : '');
    const name = str('name');
    const timeZone = str('timezone');
    if (!name || typeof r['latitude'] !== 'number' || typeof r['longitude'] !== 'number' || !isTimeZone(timeZone)) continue;
    const admin1 = str('admin1');
    const country = str('country');
    out.push({
      label: [name, admin1, country].filter(Boolean).join(', '),
      name,
      admin1,
      admin2: str('admin2'),
      country,
      countryCode: str('country_code'),
      latitude: r['latitude'] as number,
      longitude: r['longitude'] as number,
      elevation: typeof r['elevation'] === 'number' ? (r['elevation'] as number) : 0,
      timeZone,
    });
  }
  return out;
}

/** True for a zone the runtime's Intl knows. */
export function isTimeZone(zone: string): boolean {
  if (!zone) return false;
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: zone });
    return true;
  } catch {
    return false;
  }
}
