/**
 * EPW → one weather year.
 *
 * Lifted from heat-balance-studio's `src/climate/epw.ts` (itself from
 * psychrometric-studio's), with the fields that tool cut put back: dew point,
 * relative humidity and pressure for latent load, GHI, DNI and DHI for solar,
 * and wind. Field positions and missing-data markers are the EnergyPlus
 * Auxiliary Programs documentation's ("Weather Converter Program", EPW data
 * dictionary).
 *
 * **A missing-data marker is a VALUE, not a blank.** EPW writes 99.9 for an
 * unknown dry bulb; read as real it sits at the top of every percentile. Every
 * marker is turned into a gap, the gap is filled by a straight line between
 * its neighbours, and the count is reported. A file with more than
 * `EPW_MAX_FILLED_SHARE` of any series missing is refused rather than invented.
 *
 * The header also carries, when the file was made with them, the ASHRAE
 * design conditions (with the Handbook edition named) and ground
 * temperatures. Both are read and kept with their source.
 *
 * Nothing is uploaded: this runs in the browser on a dropped file.
 */
import { dewPointFromRh, rhFromDewPoint } from './psychro.ts';
import { fillGaps, firstWeekdayOf, HOURS_PER_YEAR, SERIES } from './year.ts';
import type { SeriesName, WeatherSite, WeatherSourceKind, WeatherYear } from './year.ts';

const HEADER_LINES = 8;

/** Zero-based columns in a data row, and each one's missing-data marker. */
const FIELDS: Readonly<Record<SeriesName, { readonly column: number; readonly missingAtOrAbove: number }>> = {
  dryBulbC: { column: 6, missingAtOrAbove: 99.9 },
  dewPointC: { column: 7, missingAtOrAbove: 99.9 },
  relativeHumidityPct: { column: 8, missingAtOrAbove: 999 },
  pressurePa: { column: 9, missingAtOrAbove: 999999 },
  ghiWm2: { column: 13, missingAtOrAbove: 9999 },
  dniWm2: { column: 14, missingAtOrAbove: 9999 },
  dhiWm2: { column: 15, missingAtOrAbove: 9999 },
  windMs: { column: 21, missingAtOrAbove: 999 },
};

/** More missing than this, in any one series, and the file is refused. */
export const EPW_MAX_FILLED_SHARE = 0.05;

const WEEKDAYS = ['monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday'];

/** The ASHRAE design conditions an EPW header may carry, as published. */
export interface EpwDesignConditions {
  /** The header's own words: "2025 ASHRAE Handbook -- Fundamentals - Chapter 14 …". */
  readonly source: string;
  readonly coldestMonth: number;
  /** °C. */
  readonly heating996: number;
  readonly heating99: number;
  readonly hottestMonth: number;
  /** Mean daily dry-bulb range of the hottest month, K. */
  readonly coolingDailyRange: number;
  /** 0.4% dry bulb and its mean coincident wet bulb, °C. */
  readonly cooling04: { readonly dryBulb: number; readonly wetBulb: number };
  readonly cooling1: { readonly dryBulb: number; readonly wetBulb: number };
  readonly cooling2: { readonly dryBulb: number; readonly wetBulb: number };
}

export interface EpwGroundTemperatures {
  /** m. */
  readonly depth: number;
  /** °C, January to December. */
  readonly monthly: readonly number[];
}

export interface EpwFile {
  readonly year: WeatherYear | null;
  readonly designConditions: EpwDesignConditions | null;
  readonly groundTemperatures: readonly EpwGroundTemperatures[];
  /** What the reader had to decide, and anything that stops the file being used. */
  readonly problems: readonly string[];
}

export interface EpwOptions {
  readonly source?: WeatherSourceKind;
  /** Overrides the label built from the station name. */
  readonly label?: string;
}

const num = (s: string | undefined): number => {
  const v = Number.parseFloat(s ?? '');
  return Number.isFinite(v) ? v : NaN;
};

function siteFrom(line: string): WeatherSite {
  const p = line.split(',');
  const label = [p[1], p[2], p[3]].map((s) => (s ?? '').trim()).filter(Boolean).join(', ') || 'Unnamed station';
  return {
    label,
    latitude: num(p[6]),
    longitude: num(p[7]),
    standardOffsetHours: num(p[8]),
    elevation: num(p[9]),
    timeZone: null,
  };
}

/**
 * The DESIGN CONDITIONS line. Its layout is fixed by the Weather Converter:
 * `…,Heating,<coldest month>,<99.6% DB>,<99% DB>,…,Cooling,<hottest month>,
 * <daily range>,<0.4% DB>,<MCWB>,<1% DB>,<MCWB>,<2% DB>,<MCWB>,…`.
 * Anything that does not parse to numbers returns null, never a guess.
 */
export function parseDesignConditions(line: string): EpwDesignConditions | null {
  const p = line.split(',').map((s) => s.trim());
  if (p[0] !== 'DESIGN CONDITIONS' || num(p[1]) < 1) return null;
  const h = p.indexOf('Heating');
  const c = p.indexOf('Cooling');
  if (h < 0 || c < 0) return null;
  const v = (i: number) => num(p[i]);
  const out: EpwDesignConditions = {
    source: p[2] ?? '',
    coldestMonth: v(h + 1),
    heating996: v(h + 2),
    heating99: v(h + 3),
    hottestMonth: v(c + 1),
    coolingDailyRange: v(c + 2),
    cooling04: { dryBulb: v(c + 3), wetBulb: v(c + 4) },
    cooling1: { dryBulb: v(c + 5), wetBulb: v(c + 6) },
    cooling2: { dryBulb: v(c + 7), wetBulb: v(c + 8) },
  };
  const numbers = [out.coldestMonth, out.heating996, out.heating99, out.hottestMonth, out.coolingDailyRange, out.cooling04.dryBulb, out.cooling04.wetBulb];
  return numbers.every(Number.isFinite) ? out : null;
}

/** `GROUND TEMPERATURES,<n>,<depth>,<conductivity>,<density>,<specific heat>,<12 months>,…` */
export function parseGroundTemperatures(line: string): EpwGroundTemperatures[] {
  const p = line.split(',').map((s) => s.trim());
  if (p[0] !== 'GROUND TEMPERATURES') return [];
  const count = num(p[1]);
  const out: EpwGroundTemperatures[] = [];
  for (let k = 0, i = 2; k < count && i + 16 <= p.length; k++, i += 16) {
    const monthly = p.slice(i + 4, i + 16).map(num);
    if (monthly.every(Number.isFinite)) out.push({ depth: num(p[i]), monthly });
  }
  return out;
}

/** `DATA PERIODS,1,1,Data,Sunday,1/ 1,12/31` → 6 (Sunday, ISO order), or null. */
function firstWeekdayFrom(line: string): number | null {
  const name = (line.split(',')[4] ?? '').trim().toLowerCase();
  const i = WEEKDAYS.indexOf(name);
  return i >= 0 ? i : null;
}

export function parseEpw(text: string, options: EpwOptions = {}): EpwFile {
  const lines = text.split(/\r?\n/);
  const problems: string[] = [];
  const fail = (message: string): EpwFile => ({ year: null, designConditions: null, groundTemperatures: [], problems: [...problems, message] });

  if (!(lines[0] ?? '').startsWith('LOCATION')) {
    return fail('This does not look like an EPW file: the first line should begin with "LOCATION".');
  }

  const site = siteFrom(lines[0]!);
  const header = lines.slice(0, HEADER_LINES);
  const designLine = header.find((l) => l.startsWith('DESIGN CONDITIONS'));
  const groundLine = header.find((l) => l.startsWith('GROUND TEMPERATURES'));
  const periodLine = header.find((l) => l.startsWith('DATA PERIODS'));

  const series = Object.fromEntries(SERIES.map((name) => [name, [] as number[]])) as Record<SeriesName, number[]>;
  let calendarYear: number | null = null;
  let leapDayRows = 0;
  let malformed = 0;
  let outOfOrder = false;

  for (let index = HEADER_LINES; index < lines.length; index++) {
    const line = lines[index];
    if (!line || line.trim() === '') continue;
    const parts = line.split(',');
    const month = num(parts[1]);
    const day = num(parts[2]);
    const hour = num(parts[3]);
    if (parts.length < 22 || !Number.isFinite(month) || !Number.isFinite(day) || !Number.isFinite(hour)) {
      malformed++;
      continue;
    }
    // 29 February is dropped: every year in this suite is 8760 hours.
    if (month === 2 && day === 29) {
      leapDayRows++;
      continue;
    }
    // Rows must arrive in time order, one per hour; anything else would be
    // silently re-labelled by the position it lands at.
    const expected = series.dryBulbC.length;
    if (expectedHourIndex(month, day, hour) !== expected) outOfOrder = true;
    calendarYear ??= num(parts[0]);

    for (const name of SERIES) {
      const { column, missingAtOrAbove } = FIELDS[name];
      const v = num(parts[column]);
      series[name].push(Number.isFinite(v) && v < missingAtOrAbove ? v : NaN);
    }
  }

  if (malformed > 0) problems.push(`${malformed} rows could not be read.`);
  if (leapDayRows > 0) problems.push(`29 February (${leapDayRows} hours) was dropped to make a 365-day year.`);
  const hours = series.dryBulbC.length;
  if (hours !== HOURS_PER_YEAR) {
    return fail(`This file has ${hours} hourly rows; a whole year has ${HOURS_PER_YEAR}.`);
  }
  if (outOfOrder) return fail('The hourly rows are not in time order from 1 January 01:00.');

  // Humidity: an EPW missing one of dew point and RH can be completed from
  // the other before anything is interpolated.
  const db = series.dryBulbC;
  for (let i = 0; i < HOURS_PER_YEAR; i++) {
    const dp = series.dewPointC[i]!;
    const rh = series.relativeHumidityPct[i]!;
    if (!Number.isFinite(db[i]!)) continue;
    if (Number.isFinite(rh) && !Number.isFinite(dp)) series.dewPointC[i] = dewPointFromRh(db[i]!, rh);
    if (Number.isFinite(dp) && !Number.isFinite(rh)) series.relativeHumidityPct[i] = Math.min(100, rhFromDewPoint(db[i]!, dp));
  }

  const filled = {} as Record<SeriesName, number>;
  for (const name of SERIES) {
    const values = series[name];
    if (values.every((v) => !Number.isFinite(v))) return fail(`The file has no ${name} at all.`);
    filled[name] = fillGaps(values);
    if (filled[name] > EPW_MAX_FILLED_SHARE * HOURS_PER_YEAR) {
      return fail(`${filled[name]} hours of ${name} are missing, more than ${EPW_MAX_FILLED_SHARE * 100}% of the year.`);
    }
    if (filled[name] > 0) problems.push(`${filled[name]} missing hours of ${name} were filled between their neighbours.`);
  }

  // The weekday the file declares; a TMY's months come from different years,
  // so its own calendar year is not the answer. Fall back to that year only
  // when the header names no day.
  let firstWeekday = periodLine ? firstWeekdayFrom(periodLine) : null;
  if (firstWeekday === null) {
    firstWeekday = calendarYear !== null && Number.isFinite(calendarYear) ? firstWeekdayOf(calendarYear) : 0;
    problems.push('The file names no start weekday; it was taken from the first row’s year.');
  }

  const year: WeatherYear = {
    source: options.source ?? 'upload',
    label: options.label ?? `EPW, ${site.label}`,
    site,
    ...series,
    firstWeekday,
    filled,
  };

  return {
    year,
    designConditions: designLine ? parseDesignConditions(designLine) : null,
    groundTemperatures: groundLine ? parseGroundTemperatures(groundLine) : [],
    problems,
  };
}

/** EPW hour h (1–24) on a 365-day calendar → hour index, 29 February excluded. */
function expectedHourIndex(month: number, day: number, hour: number): number {
  const starts = [0, 31, 59, 90, 120, 151, 181, 212, 243, 273, 304, 334];
  return ((starts[month - 1] ?? NaN) + day - 1) * 24 + hour - 1;
}
