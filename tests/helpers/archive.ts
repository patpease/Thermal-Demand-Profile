/**
 * A synthetic Open-Meteo archive answer, built the way the service builds
 * one: hourly stamps labelled at ONE applied offset for the whole response.
 * Each value encodes its true UTC instant (hours since `epochUtc`), so a test
 * can read back exactly which instant landed at each index.
 */
import { ARCHIVE_HOURLY } from '@peasestudio/weather';

export interface ArchiveOptions {
  readonly year: number;
  readonly timezone: string;
  /** The offset the service applied, seconds — whatever was in force when asked. */
  readonly appliedOffset: number;
  readonly epochUtc?: number;
  readonly blank?: (utcHour: number, variable: string) => boolean;
}

export function archive(options: ArchiveOptions) {
  const epoch = options.epochUtc ?? Date.UTC(options.year, 0, 1);
  const from = Date.UTC(options.year - 1, 11, 31);
  const to = Date.UTC(options.year + 1, 0, 2);
  const time: string[] = [];
  const hourly: Record<string, (number | null)[]> = Object.fromEntries(ARCHIVE_HOURLY.map((v) => [v, []]));
  for (let t = from; t < to; t += 3600_000) {
    const label = new Date(t + options.appliedOffset * 1000).toISOString().slice(0, 16);
    time.push(label);
    const utcHour = (t - epoch) / 3600_000;
    for (const v of ARCHIVE_HOURLY) {
      const value = v === 'surface_pressure' ? 1000 : v === 'relative_humidity_2m' ? 50 : utcHour;
      hourly[v]!.push(options.blank?.(utcHour, v) ? null : value);
    }
  }
  return {
    latitude: 42.36,
    longitude: -71.06,
    elevation: 12,
    timezone: options.timezone,
    utc_offset_seconds: options.appliedOffset,
    hourly: { time, ...hourly },
  };
}

/**
 * The inverse of `yearFromArchive`, for end-to-end tests: a real-shaped
 * Open-Meteo answer (America/New_York, labelled at standard time) whose hours
 * read back as `w`. 29 February repeats the 28th; it is dropped on reading.
 */
export function archiveFromYear(w: import('@peasestudio/weather').WeatherYear, year: number) {
  const offset = -5 * 3600;
  const leap = (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
  const startUtc = Date.UTC(year, 0, 1) - offset * 1000;
  const total = leap ? 8784 : 8760;
  const from = Date.UTC(year - 1, 11, 31) - offset * 1000;
  const to = Date.UTC(year + 1, 0, 2) - offset * 1000;
  const series: [string, readonly number[], number][] = [
    ['temperature_2m', w.dryBulbC, 1],
    ['dew_point_2m', w.dewPointC, 1],
    ['relative_humidity_2m', w.relativeHumidityPct, 1],
    ['surface_pressure', w.pressurePa, 0.01],
    ['shortwave_radiation', w.ghiWm2, 1],
    ['direct_normal_irradiance', w.dniWm2, 1],
    ['diffuse_radiation', w.dhiWm2, 1],
    ['wind_speed_10m', w.windMs, 1],
  ];
  const time: string[] = [];
  const hourly: Record<string, number[]> = Object.fromEntries(series.map(([n]) => [n, []]));
  for (let t = from; t < to; t += 3600_000) {
    time.push(new Date(t + offset * 1000).toISOString().slice(0, 16));
    // The interval this stamp ends: i, in the year's own hours (leap day included).
    let i = (t - startUtc) / 3600_000 - 1;
    i = Math.max(0, Math.min(total - 1, i));
    const feb29 = leap && i >= 59 * 24 && i < 60 * 24;
    const r = leap && i >= 60 * 24 ? i - 24 : feb29 ? i - 24 : i;
    for (const [name, s, k] of series) hourly[name]!.push(s[Math.max(0, Math.min(8759, r))]! * k);
  }
  return { latitude: 42.36, longitude: -71.06, elevation: 10, timezone: 'America/New_York', utc_offset_seconds: offset, hourly: { time, ...hourly } };
}
