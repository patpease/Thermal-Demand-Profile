/**
 * The stock check (D3): this building's annual heating and cooling against
 * the ComStock/ResStock spread for its type mix and climate zone. Flagged,
 * never corrected — the geometry drives the answer; the stock is a mirror.
 *
 * The band is the mix's area-weighted spread across vintages. A mix with any
 * type lacking a band for the zone gets none: half a band is not a band.
 */
import { STOCK } from '../model/generated/stock.ts';
import type { TypeParams } from '../model/types.ts';
import type { ClimateZone } from '../model/zones.ts';

export type StockVerdict = 'below' | 'inside' | 'above' | 'no-band';

export interface StockCheck {
  /** kWh/m²·yr, area-weighted stock mean. */
  readonly mean: { readonly heating: number; readonly cooling: number };
  readonly band: { readonly heating: readonly [number, number]; readonly cooling: readonly [number, number] } | null;
  readonly heating: StockVerdict;
  readonly cooling: StockVerdict;
  /** Types in the mix whose zone borrowed a neighbour's stock numbers. */
  readonly borrowed: readonly string[];
}

const verdict = (v: number, band: readonly [number, number] | undefined): StockVerdict =>
  !band ? 'no-band' : v < band[0] ? 'below' : v > band[1] ? 'above' : 'inside';

export function stockCheck(mix: readonly TypeParams[], zone: ClimateZone, annualKWhPerM2: { heating: number; cooling: number }): StockCheck | null {
  const rows = mix.map((t) => (t.id === 'custom' ? null : { t, s: STOCK[t.id][zone] }));
  if (rows.some((r) => r === null)) return null;
  const known = rows as { t: TypeParams; s: (typeof STOCK)['office-large']['5A'] }[];
  const weigh = (f: (r: (typeof known)[number]) => number) => known.reduce((a, r) => a + r.t.share * f(r), 0);
  const banded = known.every((r) => r.s.band);
  const band = banded
    ? {
        heating: [weigh((r) => r.s.band!.heating[0]), weigh((r) => r.s.band!.heating[1])] as const,
        cooling: [weigh((r) => r.s.band!.cooling[0]), weigh((r) => r.s.band!.cooling[1])] as const,
      }
    : null;
  return {
    mean: { heating: weigh((r) => r.s.heating), cooling: weigh((r) => r.s.cooling) },
    band,
    heating: verdict(annualKWhPerM2.heating, band?.heating),
    cooling: verdict(annualKWhPerM2.cooling, band?.cooling),
    borrowed: known.filter((r) => r.s.borrowedFrom).map((r) => `${r.t.label} (${zone} → ${r.s.borrowedFrom})`),
  };
}
