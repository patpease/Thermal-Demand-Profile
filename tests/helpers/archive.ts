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
