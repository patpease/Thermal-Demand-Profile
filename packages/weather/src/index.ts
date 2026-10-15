/**
 * @peasestudio/weather (PLAN D10).
 *
 * The fourth EPW consumer is the point Heat Balance Studio's backlog set for a
 * shared package, and this tool is it. For now it is an npm workspace inside
 * this repo; the siblings move onto it once it has settled.
 *
 * Phase 00 holds only the shape every source is turned into. The parsers, the
 * Open-Meteo year and the typical-year build arrive in phase 01.
 *
 * Pure: no fetch, no DOM, no React. It runs in the browser, in a Web Worker and
 * in the Cloudflare Worker alike.
 */

/** Hours in the year every result is built on. 29 February is always dropped. */
export const HOURS_PER_YEAR = 8760;

/** Where a weather year came from. Every result is labelled with it (PLAN §6). */
export type WeatherSourceKind = 'current' | 'historic' | 'actual' | 'future' | 'upload';

/**
 * One weather year, hour by hour from 1 January 00:00 local STANDARD time.
 * Canonical SI: °C, %, W/m², m/s.
 */
export interface WeatherYear {
  readonly source: WeatherSourceKind;
  /** A label for the result, the CSV header and the chart caption. */
  readonly label: string;
  readonly dryBulbC: Float64Array;
  readonly relativeHumidityPct: Float64Array;
  /** Global horizontal irradiance. */
  readonly ghiWm2: Float64Array;
  /** Direct normal irradiance. */
  readonly dniWm2: Float64Array;
  /** Diffuse horizontal irradiance. */
  readonly dhiWm2: Float64Array;
  readonly windMs: Float64Array;
  /** Weekday of 1 January, 0 = Sunday. */
  readonly firstWeekday: number;
}
