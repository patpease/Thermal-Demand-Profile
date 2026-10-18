/**
 * Warm-up (optimal start) variants for the experiments. The app's default
 * (2 h step, `control.warmupHours`, owner 18 Oct 2026) is in the engine now;
 * `noWarmup` turns it off, and `withWarmup` builds a RAMP as blended copies
 * of the type with the engine's warm-up off: an HVAC fraction of 1e-9 gives
 * occupied setpoints with no outdoor air; copies by share give a part-hour
 * mean.
 */
import type { TypeParams } from '../../src/model/types.ts';

export const EPS = 1e-9;
export const ON = 6; // the office's HVAC start, hour index (06:00)

/** The type with the engine's warm-up turned off. */
export const noWarmup = (t: TypeParams): TypeParams => ({ ...t, control: { ...t.control, warmupHours: 0 } });

/** The type with an engine step warm-up of `hours` (part hours take their share). */
export const stepWarmup = (t: TypeParams, hours: number): TypeParams => ({ ...t, control: { ...t.control, warmupHours: hours } });

/** Mean over each hour of a setpoint ramp from `start` to `end` (hours of day), 0–1. */
export function rampFractions(start: number, end: number): number[] {
  const f = (t: number) => Math.min(1, Math.max(0, (t - start) / (end - start)));
  return Array.from({ length: 24 }, (_, h) => {
    let s = 0;
    for (let k = 0; k < 60; k++) s += f(h + (k + 0.5) / 60);
    return s / 60;
  });
}

/**
 * The type as blended copies so each warm-up hour's mean setpoint is
 * `frac[h]` of the way to occupied, with no outdoor air before `ON`.
 */
export function withWarmup(type: TypeParams, frac: number[]): TypeParams[] {
  const t = noWarmup(type);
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

