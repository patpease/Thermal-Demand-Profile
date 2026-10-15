/**
 * One weather year — the shape every source is turned into (PLAN §6).
 *
 * ## The clock
 *
 * Index `i` is the hour INTERVAL [i, i+1) of the year in local STANDARD time,
 * from 1 January 00:00. Never daylight time: a load profile is a winter and a
 * summer condition, and an hour that moves with the season would put the same
 * building's peak at a different hour in March and November.
 *
 * Within the interval, an instantaneous quantity (dry bulb, humidity, pressure,
 * wind) is the value at its END, and an irradiance is the mean over it. That
 * is how an EPW defines hour 1 (the hour ending 01:00) and how Open-Meteo
 * defines a stamp (temperature at the stamp, radiation over the preceding
 * hour), so EPW hour `i + 1` and Open-Meteo's stamp at `i + 1` both land at
 * index `i`. Reading Open-Meteo's 00:00 stamp as index 0 instead would put
 * every sunrise an hour early against an EPW of the same place.
 *
 * Always 8760 hours: 29 February is dropped from a leap year, by both readers.
 *
 * Canonical SI, as everywhere in the suite: °C, %, Pa, W/m², m/s.
 */

export const HOURS_PER_YEAR = 8760;
export const DAYS_PER_YEAR = 365;

/** Where a weather year came from. Every result is labelled with it. */
export type WeatherSourceKind = 'current' | 'historic' | 'actual' | 'future' | 'upload';

export interface WeatherSite {
  /** "Boston, Massachusetts, United States" or an EPW's own station name. */
  readonly label: string;
  readonly latitude: number;
  /** Degrees east; west is negative. */
  readonly longitude: number;
  /** m above sea level. */
  readonly elevation: number;
  /** Local STANDARD time minus UTC, hours (Boston −5, all year). */
  readonly standardOffsetHours: number;
  /** IANA zone when known (a geocoded site); null for an EPW, which states only an offset. */
  readonly timeZone: string | null;
}

export interface WeatherYear {
  readonly source: WeatherSourceKind;
  /** For the CSV header, the chart caption and the result: "Open-Meteo ERA5, 2024". */
  readonly label: string;
  readonly site: WeatherSite;
  readonly dryBulbC: readonly number[];
  readonly dewPointC: readonly number[];
  readonly relativeHumidityPct: readonly number[];
  /** Station (not sea-level) pressure. */
  readonly pressurePa: readonly number[];
  /** Global horizontal irradiance. */
  readonly ghiWm2: readonly number[];
  /** Direct normal irradiance. */
  readonly dniWm2: readonly number[];
  /** Diffuse horizontal irradiance. */
  readonly dhiWm2: readonly number[];
  readonly windMs: readonly number[];
  /** Weekday of 1 January, ISO order: 0 = Monday … 6 = Sunday. */
  readonly firstWeekday: number;
  /** Hours filled because the source had none, per series. Shown, not hidden. */
  readonly filled: Readonly<Record<SeriesName, number>>;
}

export const SERIES = ['dryBulbC', 'dewPointC', 'relativeHumidityPct', 'pressurePa', 'ghiWm2', 'dniWm2', 'dhiWm2', 'windMs'] as const;
export type SeriesName = (typeof SERIES)[number];

/** Days in each month of a 365-day year. */
export const MONTH_DAYS = Object.freeze([31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31]);

/** Day of year (0-based) on which each month starts. */
export const MONTH_START_DAY = Object.freeze(MONTH_DAYS.map((_, m) => MONTH_DAYS.slice(0, m).reduce((a, b) => a + b, 0)));

export function isLeapYear(year: number): boolean {
  return (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
}

/** Month (1–12) of hour index `h`. */
export function monthOfHour(h: number): number {
  const day = Math.floor(h / 24);
  let m = 11;
  while (MONTH_START_DAY[m]! > day) m--;
  return m + 1;
}

/** Weekday (0 = Monday) of hour index `h`, given the year's first weekday. */
export function weekdayOfHour(h: number, firstWeekday: number): number {
  return (firstWeekday + Math.floor(h / 24)) % 7;
}

/** ISO weekday (0 = Monday) of 1 January of a calendar year. */
export function firstWeekdayOf(year: number): number {
  return (new Date(Date.UTC(year, 0, 1)).getUTCDay() + 6) % 7;
}

/**
 * Fill gaps (NaN) in a series by straight lines between the nearest real
 * neighbours; a gap at either end takes the nearest real value. Returns the
 * number of hours filled.
 *
 * Linear rather than "the previous hour": a six-hour gap across a sunrise held
 * flat would be a flat sunrise. A series with no real value at all cannot be
 * filled and is the caller's failure to report.
 */
export function fillGaps(values: number[]): number {
  let filled = 0;
  let last = -1;
  for (let i = 0; i <= values.length; i++) {
    if (i < values.length && !Number.isFinite(values[i])) continue;
    const gap = i - last - 1;
    if (gap > 0) {
      const a = last >= 0 ? values[last]! : values[i]!;
      const b = i < values.length ? values[i]! : a;
      for (let k = 1; k <= gap; k++) values[last + k] = a + ((b - a) * k) / (gap + 1);
      filled += gap;
    }
    last = i;
  }
  return filled;
}

/** Every reason a year is not usable, or an empty list. */
export function yearProblems(year: WeatherYear): string[] {
  const problems: string[] = [];
  for (const name of SERIES) {
    const series = year[name];
    if (series.length !== HOURS_PER_YEAR) problems.push(`${name} has ${series.length} hours, not ${HOURS_PER_YEAR}.`);
    else if (series.some((v) => !Number.isFinite(v))) problems.push(`${name} has hours that are not numbers.`);
  }
  if (!Number.isInteger(year.firstWeekday) || year.firstWeekday < 0 || year.firstWeekday > 6) problems.push('The first weekday is not 0–6.');
  return problems;
}
