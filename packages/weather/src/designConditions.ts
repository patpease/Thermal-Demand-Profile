/**
 * Design conditions derived from weather years: 99.6% / 99% heating and
 * 0.4% / 1% / 2% cooling, annual and by month (PLAN §6: "99.6% / 0.4% from
 * the same file").
 *
 * The definitions follow ASHRAE Handbook—Fundamentals, Chapter 14 (Climatic
 * Design Information): a heating percentile is the dry bulb that the coldest
 * share of the year's hours fall BELOW; a cooling percentile the dry bulb the
 * hottest share EXCEED; the mean coincident wet bulb (MCWB) is the mean wet
 * bulb of the hours at that dry bulb; the hottest month is the month with the
 * highest mean dry bulb, and its mean daily range is the mean of its days'
 * (max − min). Monthly conditions are the same percentiles within the month.
 *
 * **These are derived, and labelled so — never "ASHRAE 99.6%".** One weather
 * year, or ten years of reanalysis, is not the station record ASHRAE tabulates
 * (Heat Balance Studio measured Boston's ERA5 99.6% 2.2 K colder than the
 * published value). When a DDY or an EPW header carries the published value,
 * that wins for the level (PLAN §6).
 */
import { humidityRatioFromDewPoint, wetBulb } from './psychro.ts';
import { DAYS_PER_YEAR, HOURS_PER_YEAR, monthOfHour } from './year.ts';
import type { WeatherYear } from './year.ts';

export interface CoolingCondition {
  /** °C. */
  readonly dryBulb: number;
  /** Mean coincident wet bulb, °C. */
  readonly wetBulb: number;
}

export interface MonthlyCooling extends CoolingCondition {
  /** Mean daily dry-bulb range of the month, K. */
  readonly dailyRange: number;
}

export interface DerivedDesignConditions {
  /** "Derived from Open-Meteo ERA5, 2024 (1 year, 8,760 hours)". */
  readonly basis: string;
  readonly yearsOfRecord: number;
  readonly coldestMonth: number;
  /** °C. */
  readonly heating996: number;
  readonly heating99: number;
  readonly hottestMonth: number;
  /** Mean daily dry-bulb range of the hottest month, K. */
  readonly coolingDailyRange: number;
  readonly cooling04: CoolingCondition;
  readonly cooling1: CoolingCondition;
  readonly cooling2: CoolingCondition;
  /** 0.4% cooling by month, index 0 = January. */
  readonly monthly04: readonly MonthlyCooling[];
}

/** The value below which `pct` percent of the sorted sample falls (heat-balance-studio's rule). */
export function percentileOf(sorted: readonly number[], pct: number): number {
  if (sorted.length === 0) throw new RangeError('percentileOf: empty series');
  const index = Math.floor((pct / 100) * (sorted.length - 1));
  return sorted[Math.min(Math.max(index, 0), sorted.length - 1)]!;
}

/** Half-width of the dry-bulb bin whose hours set the coincident wet bulb, K. */
export const MCWB_BIN_K = 0.5;

interface Hour {
  readonly year: WeatherYear;
  readonly i: number;
}

function meanWetBulb(hours: readonly Hour[], dryBulb: number): number {
  let sum = 0;
  let n = 0;
  for (const { year, i } of hours) {
    const t = year.dryBulbC[i]!;
    if (Math.abs(t - dryBulb) > MCWB_BIN_K) continue;
    const p = year.pressurePa[i]!;
    sum += wetBulb(t, humidityRatioFromDewPoint(Math.min(year.dewPointC[i]!, t), p), p);
    n++;
  }
  return n > 0 ? sum / n : NaN;
}

function cooling(hours: readonly Hour[], pct: number): CoolingCondition {
  const sorted = hours.map(({ year, i }) => year.dryBulbC[i]!).sort((a, b) => a - b);
  const dryBulb = percentileOf(sorted, 100 - pct);
  return { dryBulb, wetBulb: meanWetBulb(hours, dryBulb) };
}

/** Mean of each day's (max − min) over the days of one month, across all years. */
function meanDailyRange(years: readonly WeatherYear[], month: number): number {
  let sum = 0;
  let n = 0;
  for (const year of years) {
    for (let d = 0; d < DAYS_PER_YEAR; d++) {
      if (monthOfHour(d * 24) !== month) continue;
      const day = year.dryBulbC.slice(d * 24, d * 24 + 24);
      sum += Math.max(...day) - Math.min(...day);
      n++;
    }
  }
  return sum / n;
}

export function deriveDesignConditions(years: readonly WeatherYear[]): DerivedDesignConditions {
  if (years.length === 0) throw new RangeError('deriveDesignConditions: no years');
  const hours: Hour[] = [];
  const byMonth: Hour[][] = Array.from({ length: 12 }, () => []);
  const monthSum = new Array<number>(12).fill(0);
  const monthCount = new Array<number>(12).fill(0);
  for (const year of years) {
    for (let i = 0; i < HOURS_PER_YEAR; i++) {
      const h = { year, i };
      const m = monthOfHour(i) - 1;
      hours.push(h);
      byMonth[m]!.push(h);
      monthSum[m]! += year.dryBulbC[i]!;
      monthCount[m]!++;
    }
  }

  const means = monthSum.map((s, m) => s / monthCount[m]!);
  const coldestMonth = means.indexOf(Math.min(...means)) + 1;
  const hottestMonth = means.indexOf(Math.max(...means)) + 1;
  const sorted = hours.map(({ year, i }) => year.dryBulbC[i]!).sort((a, b) => a - b);

  const labels = [...new Set(years.map((y) => y.label))].join('; ');
  const basis = `Derived from ${labels} (${years.length} year${years.length === 1 ? '' : 's'}, ${hours.length.toLocaleString('en-US')} hours)`;

  return {
    basis,
    yearsOfRecord: years.length,
    coldestMonth,
    heating996: percentileOf(sorted, 0.4),
    heating99: percentileOf(sorted, 1),
    hottestMonth,
    coolingDailyRange: meanDailyRange(years, hottestMonth),
    cooling04: cooling(hours, 0.4),
    cooling1: cooling(hours, 1),
    cooling2: cooling(hours, 2),
    monthly04: byMonth.map((monthHours, m) => ({ ...cooling(monthHours, 0.4), dailyRange: meanDailyRange(years, m + 1) })),
  };
}
