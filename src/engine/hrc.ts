/**
 * Heat recovery chiller sizing from the simultaneous load (PLAN §7).
 *
 * For a candidate capacity C, against the hourly simultaneous load s:
 *   hours at full capacity   the hours with s ≥ C
 *   equivalent full-load h   Σ min(s, C) / C
 *   heat recovered           Σ min(s, C)            (W × 1 h = Wh)
 * The SUGGESTED capacity is where C × hours-at-full-capacity is largest: the
 * largest rectangle that fits under the simultaneous load duration curve.
 */
export interface HrcPoint {
  /** W. */
  readonly capacity: number;
  readonly fullHours: number;
  readonly equivalentFullLoadHours: number;
  /** Wh/yr. */
  readonly recovered: number;
}

/** The duration curve: hourly values sorted high to low, zeros dropped. */
export function durationCurve(series: ArrayLike<number>, floor = 1): number[] {
  const out: number[] = [];
  for (let i = 0; i < series.length; i++) if (series[i]! > floor) out.push(series[i]!);
  return out.sort((a, b) => b - a);
}

export function hrcAt(series: ArrayLike<number>, capacity: number): HrcPoint {
  let full = 0;
  let recovered = 0;
  for (let i = 0; i < series.length; i++) {
    const s = series[i]!;
    if (s >= capacity) full++;
    recovered += Math.min(s, capacity);
  }
  return { capacity, fullHours: full, equivalentFullLoadHours: capacity > 0 ? recovered / capacity : 0, recovered };
}

/** Null when there is no simultaneous load at all. */
export function suggestHrc(series: ArrayLike<number>): HrcPoint | null {
  const curve = durationCurve(series);
  if (curve.length === 0) return null;
  let best = 0;
  for (let k = 1; k < curve.length; k++) if (curve[k]! * (k + 1) > curve[best]! * (best + 1)) best = k;
  return hrcAt(series, curve[best]!);
}
