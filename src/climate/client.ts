/**
 * The browser's side of the weather relay: what it asks /api/* for, and the
 * typical year it builds from the answers.
 *
 * The "current" weather (PLAN D6) is a typical year from the last ten whole
 * years. It is built HERE, not in the Worker: the free plan gives a Worker
 * 10 ms of CPU per invocation, and parsing ten years of hourly archive is
 * far more than that. Each year is its own /api/weather request, edge-cached
 * and shared by everyone asking about the same place; the browser fetches
 * the ten in parallel and runs ISO 15927-4's selection on them.
 */
import { buildTypicalYear, lastCompleteYear } from '@peasestudio/weather';
import type { TypicalYear, WeatherYear } from '@peasestudio/weather';

import { PATHS } from './relay.ts';
import type { WeatherPayload } from './relay.ts';

/** Ten whole years, the record the plan settles on (PLAN §6). */
export const TYPICAL_RECORD_YEARS = 10;

/** GET a path and parse its JSON; throws with the relay's own message on failure. */
export type GetJson = (path: string) => Promise<unknown>;

export function typicalYears(today = new Date()): number[] {
  const last = lastCompleteYear(today);
  return Array.from({ length: TYPICAL_RECORD_YEARS }, (_, k) => last - TYPICAL_RECORD_YEARS + 1 + k);
}

export async function fetchYear(get: GetJson, latitude: number, longitude: number, year: number): Promise<WeatherYear> {
  const body = (await get(`${PATHS.weather}?lat=${latitude.toFixed(2)}&lon=${longitude.toFixed(2)}&year=${year}`)) as WeatherPayload;
  return body.year;
}

/** The current typical year for a site, labelled with its record and its months' sources. */
export async function fetchTypicalYear(get: GetJson, latitude: number, longitude: number, today = new Date()): Promise<TypicalYear> {
  const years = typicalYears(today);
  const data = await Promise.all(years.map((y) => fetchYear(get, latitude, longitude, y)));
  return buildTypicalYear(data, `Open-Meteo ERA5, typical year from ${years[0]}–${years[years.length - 1]} (ISO 15927-4)`);
}
