/**
 * Warm-up (optimal start) as blended copies of a type — the experiments'
 * shared helper, no engine change. An HVAC fraction of 1e-9 gives occupied
 * setpoints with no outdoor air; copies by share give a part-hour mean.
 */
import type { TypeParams } from '../../src/model/types.ts';

export const EPS = 1e-9;
export const ON = 6; // the office's HVAC start, hour index (06:00)

/** Mean over each hour of a setpoint ramp from `start` to `end` (hours of day), 0–1. */
export function rampFractions(start: number, end: number): number[] {
  const f = (t: number) => Math.min(1, Math.max(0, (t - start) / (end - start)));
  return Array.from({ length: 24 }, (_, h) => {
    let s = 0;
    for (let k = 0; k < 60; k++) s += f(h + (k + 0.5) / 60);
    return s / 60;
  });
}

/** Step: occupied from `start` (part hour = its share of the hour). */
export const stepFractions = (start: number, end: number) => Array.from({ length: 24 }, (_, h) => Math.min(1, Math.max(0, Math.min(h + 1, end) - Math.max(h, start))));

/**
 * The type as blended copies so each warm-up hour's mean setpoint is
 * `frac[h]` of the way to occupied, with no outdoor air before `ON`.
 */
export function withWarmup(t: TypeParams, frac: number[]): TypeParams[] {
  const warm = frac.map((v, h) => (h < ON ? v : 0));
  const levels = [...new Set(warm.filter((v) => v > 1e-12))].sort((a, b) => a - b);
  if (levels.length === 0) return [t];
  // Copy k is "on" in every warm-up hour whose fraction is at least level k.
  const cuts = [0, ...levels];
  const copies: TypeParams[] = [];
  for (let k = 0; k < cuts.length; k++) {
    const share = (k + 1 < cuts.length ? cuts[k + 1]! : 1) - cuts[k]!;
    if (share <= 1e-12) continue;
    const on = k + 1 < cuts.length ? cuts[k + 1]! : 1; // this copy is on where warm ≥ on
    const hvac = t.control.hvac.map((v, h) => (h < ON && warm[h]! >= on - 1e-12 ? EPS : v));
    copies.push({ ...t, share: t.share * share, control: { ...t.control, hvac } });
  }
  if (copies.length > 5) throw new Error('more than five levels');
  return copies;
}

