/**
 * The "current" typical year (PLAN D6, §6): twelve real months picked from a
 * run of recent years, stitched into one 8760.
 *
 * Month selection follows ISO 15927-4 (Hygrothermal performance of buildings
 * — Calculation and presentation of climatic data — Part 4: Hourly data for
 * assessing the annual energy use for heating and cooling):
 *
 *   1. For each calendar month and each PRIMARY parameter — dry bulb, global
 *      horizontal irradiance, relative humidity — the daily means of every
 *      year form a long-term cumulative distribution; each year's own month
 *      is scored against it by the Finkelstein–Schafer statistic.
 *   2. Each candidate year is RANKED per parameter by that statistic, and the
 *      three ranks are summed.
 *   3. Of the three candidates with the lowest summed rank, the one whose
 *      monthly mean wind speed is closest to the long-term monthly mean is
 *      chosen.
 *   4. The twelve months are concatenated; for 8 hours either side of each
 *      junction the values are joined by linear interpolation.
 *
 * The seam ramp and the shape of the FS code come from `tmygen` (Shahab
 * Salehi, MIT, github.com/shahabsalehi/Typical-Meteorological-Year-generation,
 * commit a56d7da), which selects by a WEIGHTED sum of FS values instead
 * (Salehi's research method). Here the CDFs are the standard's (Eqs. 1–2,
 * K/(N+1) and J/(n+1)), and steps 2–3 are its rank sum and wind test as
 * Libralato et al. (2019) and Kalamees and Kurnitski (2006) describe them.
 * statflow's `calculate_HDY` was reviewed (16 Oct 2026) and not used: it
 * does not run as published. Two departures from tmygen, both fixes:
 *
 *   - Irradiance is NOT interpolated across a seam. A month boundary is at
 *     midnight, so ±8 h runs from 16:00 to 08:00: a straight line between the
 *     two ends puts sunlight on the night. Irradiance is left as recorded.
 *   - Dry bulb and dew point are interpolated and RH recomputed from them, so
 *     the three stay physically consistent through the seam.
 */
import { rhFromDewPoint } from './psychro.ts';
import { HOURS_PER_YEAR, MONTH_DAYS, MONTH_START_DAY, SERIES } from './year.ts';
import type { SeriesName, WeatherYear } from './year.ts';

/** ISO 15927-4's primary parameters, by the series that carry them. */
export const PRIMARY: readonly SeriesName[] = ['dryBulbC', 'ghiWm2', 'relativeHumidityPct'];
/** How many of the best summed ranks go to the wind-speed test. */
export const WIND_SHORTLIST = 3;
/** Hours either side of a junction joined by interpolation. */
export const SEAM_HOURS = 8;
/** Series interpolated at a seam; RH follows from dry bulb and dew point. */
export const SEAM_SERIES: readonly SeriesName[] = ['dryBulbC', 'dewPointC', 'pressurePa', 'windMs'];

/**
 * Finkelstein–Schafer statistic, as ISO 15927-4:2005 §5.3.1 defines it:
 *
 *   Φ(p, m, i) = K(i) / (N + 1)   the long-term CDF: K the rank of the value
 *                                  among the calendar month's daily means in
 *                                  every year, N how many there are (Eq. 1)
 *   F(p, y, m, i) = J(i) / (n + 1) the year's own CDF: J its rank within that
 *                                  month and year, n the days (Eq. 2)
 *   FS = Σᵢ |F − Φ|               summed over the month's days
 *
 * Equations 1 and 2 are read from the standard's own published preview; the
 * sum is as Libralato et al. (IBPSA BS2019) and Kalamees and Kurnitski (Proc.
 * Estonian Acad. Sci. Eng., 2006) give it. tmygen (ported in phase 05) used
 * K/N and J/n and a mean; within one month the ranking rarely differs, but
 * this is the standard's form. A value tied with others in the long-term set
 * takes the highest rank among them (the count of values ≤ it).
 */
export function fsDistance(sample: readonly number[], reference: readonly number[]): number {
  if (sample.length === 0 || reference.length === 0) throw new RangeError('fsDistance: empty input');
  const s = [...sample].sort((a, b) => a - b);
  const r = [...reference].sort((a, b) => a - b);
  const countAtMost = (sorted: number[], x: number) => {
    let lo = 0;
    let hi = sorted.length;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (sorted[mid]! <= x) lo = mid + 1;
      else hi = mid;
    }
    return lo;
  };
  const n = s.length;
  const N = r.length;
  let sum = 0;
  for (let i = 0; i < n; i++) sum += Math.abs((i + 1) / (n + 1) - countAtMost(r, s[i]!) / (N + 1));
  return sum;
}

/** Daily means of one series over one month of one year. */
function dailyMeans(series: readonly number[], month: number): number[] {
  const out: number[] = [];
  const first = MONTH_START_DAY[month - 1]!;
  for (let d = first; d < first + MONTH_DAYS[month - 1]!; d++) {
    let sum = 0;
    for (let h = d * 24; h < d * 24 + 24; h++) sum += series[h]!;
    out.push(sum / 24);
  }
  return out;
}

export interface MonthChoice {
  readonly month: number;
  /** Index into the input years, and the calendar year when the label says it. */
  readonly index: number;
  readonly sourceLabel: string;
  /** FS statistic per primary parameter, and the summed rank. */
  readonly fs: Readonly<Record<string, number>>;
  readonly rankSum: number;
  /** |monthly mean wind − long-term mean|, m/s. */
  readonly windDeviation: number;
}

export interface TypicalYear {
  readonly year: WeatherYear;
  readonly months: readonly MonthChoice[];
}

/** Pick one month: rank sum over the primary parameters, then the wind test. */
export function chooseMonth(years: readonly WeatherYear[], month: number): MonthChoice {
  const fs: Record<string, number[]> = {};
  for (const p of PRIMARY) {
    const perYear = years.map((y) => dailyMeans(y[p], month));
    const reference = perYear.flat();
    fs[p] = perYear.map((d) => fsDistance(d, reference));
  }
  // Ties share a rank (1 + how many are strictly better): ranking tied
  // years by their position in the input would hand the earliest year an
  // advantage it did not earn.
  const rankSum = years.map(() => 0);
  for (const p of PRIMARY) {
    const scores = fs[p]!;
    scores.forEach((v, i) => (rankSum[i]! += 1 + scores.filter((w) => w < v - 1e-12).length));
  }
  const monthlyWind = years.map((y) => dailyMeans(y.windMs, month).reduce((a, b) => a + b, 0) / MONTH_DAYS[month - 1]!);
  const longTerm = monthlyWind.reduce((a, b) => a + b, 0) / monthlyWind.length;
  const shortlist = years
    .map((_, i) => i)
    .sort((a, b) => rankSum[a]! - rankSum[b]! || a - b)
    .slice(0, WIND_SHORTLIST);
  const index = shortlist.reduce((best, i) =>
    Math.abs(monthlyWind[i]! - longTerm) < Math.abs(monthlyWind[best]! - longTerm) - 1e-12 ? i : best,
  );
  return {
    month,
    index,
    sourceLabel: years[index]!.label,
    fs: Object.fromEntries(PRIMARY.map((p) => [p, fs[p]![index]!])),
    rankSum: rankSum[index]!,
    windDeviation: Math.abs(monthlyWind[index]! - longTerm),
  };
}

/**
 * Twelve chosen months, stitched and smoothed. All input years must be on
 * the same site, 8760 hours, local standard time (year.ts) — so a month is
 * the same hours in every one of them.
 */
export function buildTypicalYear(years: readonly WeatherYear[], label: string): TypicalYear {
  if (years.length < 2) throw new RangeError('A typical year needs at least two years to choose between.');
  const months = Array.from({ length: 12 }, (_, m) => chooseMonth(years, m + 1));

  const out = Object.fromEntries(SERIES.map((n) => [n, new Array<number>(HOURS_PER_YEAR)])) as Record<SeriesName, number[]>;
  const filled = Object.fromEntries(SERIES.map((n) => [n, 0])) as Record<SeriesName, number>;
  for (const c of months) {
    const from = MONTH_START_DAY[c.month - 1]! * 24;
    const to = from + MONTH_DAYS[c.month - 1]! * 24;
    const src = years[c.index]!;
    for (const n of SERIES) {
      for (let h = from; h < to; h++) out[n][h] = src[n][h]!;
      // Where in its year a source filled is not kept, so its count is
      // carried over in proportion to the hours used — an estimate, said so.
      filled[n] += Math.round((src.filled[n] * (to - from)) / HOURS_PER_YEAR);
    }
  }

  // Seams: the eleven month junctions, ±8 h joined by a straight line.
  for (let m = 1; m < 12; m++) {
    const seam = MONTH_START_DAY[m]! * 24;
    const start = seam - SEAM_HOURS;
    const stop = seam + SEAM_HOURS - 1;
    for (const n of SEAM_SERIES) {
      const a = out[n][start]!;
      const b = out[n][stop]!;
      for (let h = start; h <= stop; h++) out[n][h] = a + ((b - a) * (h - start)) / (stop - start);
    }
    for (let h = start; h <= stop; h++) {
      out.dewPointC[h] = Math.min(out.dewPointC[h]!, out.dryBulbC[h]!);
      out.relativeHumidityPct[h] = Math.min(100, rhFromDewPoint(out.dryBulbC[h]!, out.dewPointC[h]!));
    }
  }

  const first = years[0]!;
  // The weekday follows the January chosen, so weekday schedules stay on the
  // calendar of the month they meet first.
  const jan = years[months[0]!.index]!;
  return {
    months,
    year: {
      source: 'current',
      label,
      site: first.site,
      ...out,
      firstWeekday: jan.firstWeekday,
      filled,
    },
  };
}

/** For the CSV comment line and Learn: "Jan 2019, Feb 2023, …". */
export function describeChoices(t: TypicalYear): string {
  const names = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  return t.months.map((c) => `${names[c.month - 1]} ${c.sourceLabel.replace(/^.*?(\d{4})$/, '$1')}`).join(', ');
}
