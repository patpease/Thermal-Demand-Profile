/**
 * What the design-day and typical-day charts draw, in both views (PLAN §7):
 * Simple = heating, cooling and DHW totals; Detailed = every term stacked.
 * The charts themselves are phase 07; this is their data, tested now.
 */
import type { TermId } from '../model/types.ts';
import type { Profile } from './run.ts';
import type { DesignDays } from './rts/designDays.ts';
import { TERM_IDS } from './simulate.ts';
import { typicalDays } from './typical.ts';
import type { DayType, TypicalDays } from './typical.ts';

export type View = 'simple' | 'detailed';

/** A stack layer: one of the terms, or latent cooling. */
export type StackId = TermId | 'latent';

export interface DayStack {
  /** W per hour. */
  readonly total: readonly number[];
  /** W per hour per term, only terms that are ever non-zero. Sums to `total`. */
  readonly components: Readonly<Partial<Record<StackId, readonly number[]>>>;
}

export interface DesignDaySeries {
  readonly heating: DayStack;
  /** Null while the cooling design day waits for its tables. */
  readonly cooling: (DayStack & { readonly month: number }) | null;
  /** The year's peak DHW day from the 8760, with its day of year (0-based). */
  readonly dhw: { readonly hourly: readonly number[]; readonly day: number };
}

const nonZero = (c: Partial<Record<StackId, readonly number[]>>) =>
  Object.fromEntries(Object.entries(c).filter(([, v]) => v!.some((x) => Math.abs(x) > 1e-9))) as Partial<Record<StackId, readonly number[]>>;

export function designDaySeries(design: DesignDays, profile: Profile): DesignDaySeries {
  const h = design.heating;
  const heating: DayStack = {
    total: h.hourly,
    components: nonZero(Object.fromEntries(Object.entries(h.components).map(([k, v]) => [k, new Array<number>(24).fill(v!)]))),
  };
  const w = design.cooling?.worst;
  const cooling = w
    ? { month: w.month, total: w.total, components: nonZero({ ...w.components, latent: w.latent }) }
    : null;

  let bestDay = 0;
  let best = -1;
  for (let d = 0; d < 365; d++) {
    let sum = 0;
    for (let i = d * 24; i < d * 24 + 24; i++) sum += profile.dhw[i]!;
    if (sum > best) ((best = sum), (bestDay = d));
  }
  return { heating, cooling, dhw: { hourly: Array.from(profile.dhw.slice(bestDay * 24, bestDay * 24 + 24)), day: bestDay } };
}

export interface TypicalSeries {
  readonly heating: TypicalDays;
  readonly cooling: TypicalDays;
  readonly dhw: TypicalDays;
  /** Detailed view only: each term's heating and cooling share. */
  readonly components?: {
    readonly heating: Readonly<Partial<Record<StackId, TypicalDays>>>;
    readonly cooling: Readonly<Partial<Record<StackId, TypicalDays>>>;
  };
}

export function typicalSeries(profile: Profile, firstWeekday: number, day: DayType, view: View): TypicalSeries {
  const simple = {
    heating: typicalDays(profile.heating, firstWeekday, day),
    cooling: typicalDays(profile.coolingTotal, firstWeekday, day),
    dhw: typicalDays(profile.dhw, firstWeekday, day),
  };
  if (view === 'simple') return simple;
  const family = (f: 'heating' | 'cooling') =>
    Object.fromEntries(
      TERM_IDS.filter((id) => profile.components[f][id].some((v) => v > 0)).map((id) => [id, typicalDays(profile.components[f][id], firstWeekday, day)]),
    ) as Partial<Record<StackId, TypicalDays>>;
  // Latent cooling is a layer of its own in the Detailed cooling stack.
  const cooling = { ...family('cooling'), latent: typicalDays(profile.coolingLatent, firstWeekday, day) };
  return { ...simple, components: { heating: family('heating'), cooling } };
}
