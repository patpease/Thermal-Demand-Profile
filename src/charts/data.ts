/**
 * What each chart draws, from one run (phase 07). Pure: no React, no DOM, so
 * the suite checks every number a chart puts on screen. Canonical SI; the
 * charts convert at the edge.
 *
 * Detailed stacks group the terms into at most six layers (the rest of the
 * dataviz rules: past ~7 classes a reader cannot tell them apart). The groups
 * are ordered and drawn as lightness steps of the side's own hue — heating
 * terms in the heating hue, cooling terms in the cooling hue — with a legend
 * and a table, and every layer sums to the total (rule 3).
 */
import { DAYS_PER_YEAR, HOURS_PER_YEAR, MONTH_DAYS, MONTH_START_DAY } from '@peasestudio/weather';

import { durationCurve } from '../engine/hrc.ts';
import type { Profile } from '../engine/run.ts';
import type { StackId } from '../engine/series.ts';

export type Side = 'heating' | 'cooling';
export type Role = 'heat' | 'cool' | 'sim' | 'dhw';

export const GROUPS = ['envelope', 'air', 'solar', 'internal', 'interzone', 'latent'] as const;
export type GroupId = (typeof GROUPS)[number];

export const GROUP_OF: Record<StackId, GroupId> = {
  walls: 'envelope',
  windows: 'envelope',
  roof: 'envelope',
  ground: 'envelope',
  infiltration: 'air',
  ventilation: 'air',
  'outdoor-air': 'air',
  solar: 'solar',
  people: 'internal',
  lighting: 'internal',
  equipment: 'internal',
  interzone: 'interzone',
  latent: 'latent',
};

export interface Layer {
  readonly id: GroupId;
  /** W, one per x position. */
  readonly values: readonly number[];
}

/** Terms → ordered group layers, dropping groups that are zero throughout. Sums are kept exactly. */
export function groupLayers(components: Readonly<Partial<Record<StackId, readonly number[]>>>, length: number): Layer[] {
  const sums = new Map<GroupId, number[]>();
  for (const [id, values] of Object.entries(components) as [StackId, readonly number[]][]) {
    const g = GROUP_OF[id];
    const acc = sums.get(g) ?? new Array<number>(length).fill(0);
    for (let i = 0; i < length; i++) acc[i]! += values[i] ?? 0;
    sums.set(g, acc);
  }
  return GROUPS.filter((g) => sums.get(g)?.some((v) => Math.abs(v) > 1e-9)).map((g) => ({ id: g, values: sums.get(g)! }));
}

/** Cumulative tops of a stack: tops[k][i] = Σ layers 0..k at i. */
export function stackTops(layers: readonly Layer[], length: number): number[][] {
  const run = new Array<number>(length).fill(0);
  return layers.map((l) => {
    for (let i = 0; i < length; i++) run[i]! += l.values[i]!;
    return [...run];
  });
}

// ------------------------------------------------------------------ the year

export interface YearData {
  /** Daily peak, W, 365 each. */
  readonly heating: readonly number[];
  readonly cooling: readonly number[];
  readonly simultaneous: readonly number[];
  /** Hot water's own daily peak, drawn below the line with heating (R10). */
  readonly dhw: readonly number[];
}

export function dailyPeaks(p: Profile): YearData {
  const peak = (s: ArrayLike<number>) =>
    Array.from({ length: DAYS_PER_YEAR }, (_, d) => {
      let m = 0;
      for (let i = d * 24; i < d * 24 + 24; i++) if (s[i]! > m) m = s[i]!;
      return m;
    });
  return { heating: peak(p.heating), cooling: peak(p.coolingTotal), simultaneous: peak(p.simultaneous), dhw: peak(p.dhw) };
}

/**
 * The heat map's class per hour: simultaneous where both run (the reason the
 * tool exists), else whichever of heating and cooling is larger, else none.
 * Intensity is the hour's value over the class's own maximum, in five bins.
 */
export type CellClass = 'heat' | 'cool' | 'sim' | 'none';
export const HEAT_BINS = 5;

export interface HeatCell {
  readonly kind: CellClass;
  /** 0 … HEAT_BINS − 1. */
  readonly bin: number;
}

export function heatCells(p: Profile): { cells: HeatCell[]; max: Record<'heat' | 'cool' | 'sim', number> } {
  const ON = 1;
  const max = { heat: 0, cool: 0, sim: 0 };
  const kinds: CellClass[] = new Array(HOURS_PER_YEAR);
  const value = new Float64Array(HOURS_PER_YEAR);
  for (let i = 0; i < HOURS_PER_YEAR; i++) {
    const h = p.heating[i]!;
    const c = p.coolingTotal[i]!;
    const s = p.simultaneous[i]!;
    const kind: CellClass = s > ON ? 'sim' : h > ON && h >= c ? 'heat' : c > ON ? 'cool' : 'none';
    kinds[i] = kind;
    const v = kind === 'sim' ? s : kind === 'heat' ? h : kind === 'cool' ? c : 0;
    value[i] = v;
    if (kind !== 'none' && v > max[kind]) max[kind] = v;
  }
  const cells = kinds.map((kind, i) => ({
    kind,
    bin: kind === 'none' ? 0 : Math.min(HEAT_BINS - 1, Math.floor((value[i]! / (max[kind] || 1)) * HEAT_BINS)),
  }));
  return { cells, max };
}

// ------------------------------------------------------------------ monthly

export interface MonthTotals {
  /** Wh per month, 12 each. */
  readonly heating: readonly number[];
  readonly cooling: readonly number[];
  readonly dhw: readonly number[];
  readonly simultaneous: readonly number[];
}

export function monthlyTotals(p: Profile): MonthTotals {
  const sum = (s: ArrayLike<number>) =>
    MONTH_START_DAY.map((first, m) => {
      let t = 0;
      for (let i = first * 24; i < (first + MONTH_DAYS[m]!) * 24; i++) t += s[i]!;
      return t;
    });
  return { heating: sum(p.heating), cooling: sum(p.coolingTotal), dhw: sum(p.dhw), simultaneous: sum(p.simultaneous) };
}

// --------------------------------------------------------------- frequency

/** The load duration curve, sampled to at most `points` steps, keeping the peak and the last hour. */
export function sampledCurve(series: ArrayLike<number>, points: number): { hours: number; values: { hour: number; value: number }[] } {
  const curve = durationCurve(series);
  const n = curve.length;
  if (n === 0) return { hours: 0, values: [] };
  const step = Math.max(1, Math.ceil(n / points));
  const values: { hour: number; value: number }[] = [];
  for (let i = 0; i < n; i += step) values.push({ hour: i, value: curve[i]! });
  if (values[values.length - 1]!.hour !== n - 1) values.push({ hour: n - 1, value: curve[n - 1]! });
  return { hours: n, values };
}

// --------------------------------------------------------------- axes

/** Clean ticks from 0 to at least `max`: 1, 2, 2.5 or 5 × 10ⁿ. */
export function niceTicks(max: number, count = 4): number[] {
  if (!(max > 0)) return [0, 1];
  const raw = max / count;
  const mag = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map((k) => k * mag).find((s) => s >= raw)!;
  const ticks: number[] = [];
  for (let v = 0; v < max + step * 0.999; v += step) ticks.push(Number(v.toPrecision(12)));
  return ticks;
}

export const MONTH_LABELS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'] as const;
export const MONTH_NAMES = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'] as const;

/** "Jan 21" for a day of the year, 0-based. */
export function dayLabel(day: number): string {
  let m = 11;
  while (MONTH_START_DAY[m]! > day) m--;
  return `${MONTH_LABELS[m]} ${day - MONTH_START_DAY[m]! + 1}`;
}

// ------------------------------------------------------------------ bins

export interface LoadBin {
  /** Share of the series' own peak, 0–1: the bin is [from, to), the last one closed. */
  readonly from: number;
  readonly to: number;
  /** Hours with load whose value falls in the bin. */
  readonly hours: number;
}

/**
 * The frequency bins (PLAN §7: "bins + duration curve"): the hours with load
 * counted by their share of the series' peak, in `n` equal bins. Every hour
 * with load lands in exactly one bin, so the bins sum to the hours with load.
 */
export function loadBins(series: ArrayLike<number>, n = 10, floor = 1): { peak: number; bins: LoadBin[] } {
  let peak = 0;
  for (let i = 0; i < series.length; i++) if (series[i]! > peak) peak = series[i]!;
  const counts = new Array<number>(n).fill(0);
  if (peak > floor) {
    for (let i = 0; i < series.length; i++) {
      const v = series[i]!;
      if (v > floor) counts[Math.min(n - 1, Math.floor((v / peak) * n))]!++;
    }
  }
  return { peak, bins: counts.map((hours, k) => ({ from: k / n, to: (k + 1) / n, hours })) };
}

// ------------------------------------------------------- the year, zoomed

/** A window of whole days, [from, to). The full year is { from: 0, to: 365 }. */
export interface DayWindow {
  readonly from: number;
  readonly to: number;
}

export const FULL_YEAR: DayWindow = { from: 0, to: 365 };
/** At or under this many days the year chart draws every hour, not each day's peak. */
export const HOURLY_BELOW_DAYS = 31;
/** The narrowest zoom: two days. */
export const MIN_WINDOW_DAYS = 2;

/** A dragged span of days, widened to the minimum and kept inside the year. */
export function zoomWindow(a: number, b: number): DayWindow {
  const clamp = (v: number) => Math.max(0, Math.min(365, v));
  let from = Math.floor(clamp(Math.min(a, b)));
  let to = Math.ceil(clamp(Math.max(a, b)));
  if (to - from < MIN_WINDOW_DAYS) {
    const mid = (from + to) / 2;
    from = Math.round(mid - MIN_WINDOW_DAYS / 2);
    to = from + MIN_WINDOW_DAYS;
  }
  if (from < 0) ((to -= from), (from = 0));
  if (to > 365) ((from -= to - 365), (to = 365));
  return { from: Math.max(0, from), to: Math.min(365, to) };
}

/** One day, hour by hour, W: what the day panel draws. */
export interface DayDetail {
  readonly day: number;
  readonly heating: readonly number[];
  readonly cooling: readonly number[];
  readonly simultaneous: readonly number[];
  readonly dhw: readonly number[];
  /** Wh over the day. */
  readonly energy: { readonly heating: number; readonly cooling: number; readonly dhw: number; readonly simultaneous: number };
}

export function dayDetail(p: Profile, day: number): DayDetail {
  const slice = (s: ArrayLike<number>) => Array.from({ length: 24 }, (_, h) => s[day * 24 + h]!);
  const heating = slice(p.heating);
  const cooling = slice(p.coolingTotal);
  const simultaneous = slice(p.simultaneous);
  const dhw = slice(p.dhw);
  const sum = (a: readonly number[]) => a.reduce((x, y) => x + y, 0);
  return { day, heating, cooling, simultaneous, dhw, energy: { heating: sum(heating), cooling: sum(cooling), dhw: sum(dhw), simultaneous: sum(simultaneous) } };
}
