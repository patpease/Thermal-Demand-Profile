/**
 * The tables RTS runs on: ASHRAE Handbook—Fundamentals Ch. 18's
 * representative conduction time series (CTS), radiant time series (RTF,
 * solar and nonsolar), and the radiant/convective splits of each heat gain.
 *
 * NOT IN THE REPOSITORY YET. They are the Handbook's, and a number badged
 * with a standard is cited (rule 8): the owner supplies them (BACKLOG). Until
 * then `RTS_TABLES` is null, the cooling design day reports that it is
 * waiting for them, and the method is tested on synthetic tables that check
 * its arithmetic, not its numbers.
 *
 * The CTS part is no longer blocking: the tool generates its own from stated
 * assemblies (`cts.ts`, `generated/cts.ts`) at the owner's request. RTF and
 * the radiant splits still wait.
 *
 * RTF arrived 17 Oct 2026 (Tables 19–21, `ch18.ts`). Still null until the
 * radiant splits (Table 14) and the choices in BACKLOG (mass-class mapping,
 * carpet, % glass) are settled.
 */
import type { MassClass } from '../../model/types.ts';

/** 24 fractions summing to 1: the share of a heat gain appearing j hours later. */
export type Series24 = readonly number[];

export interface RtsTables {
  /** Where the numbers came from: edition and table. */
  readonly source: string;
  /**
   * CTS for the run's wall and roof. Optional: absent, the tool's own
   * generated series for the envelope's chosen assemblies are used
   * (`generated/cts.ts`, interim at the owner's request, 15 Oct 2026).
   */
  readonly cts?: { readonly wall: Series24; readonly roof: Series24 };
  /** RTF by zone construction class. */
  readonly rtf: Readonly<Record<MassClass, { readonly solar: Series24; readonly nonsolar: Series24 }>>;
  /** Radiant fraction of each heat gain, 0–1. */
  readonly radiant: {
    readonly people: number;
    readonly lighting: number;
    readonly equipment: number;
    readonly wallConduction: number;
    readonly roofConduction: number;
    readonly windowConduction: number;
    /** Beam solar through unshaded glass: ASHRAE puts all of it on the solar RTF. */
    readonly solarBeam: number;
    readonly solarDiffuse: number;
  };
}

/** Awaiting the owner's Ch. 18 tables. */
export const RTS_TABLES: RtsTables | null = null;

export class TableError extends Error {}

/** Every series 24 long, non-negative, summing to 1; every split 0–1. */
export function checkTables(t: RtsTables): void {
  const series = (name: string, s: Series24) => {
    if (s.length !== 24 || s.some((v) => !(v >= 0))) throw new TableError(`${name}: 24 non-negative fractions`);
    const sum = s.reduce((a, b) => a + b, 0);
    if (Math.abs(sum - 1) > 0.005) throw new TableError(`${name}: sums to ${sum.toFixed(3)}, not 1`);
  };
  if (t.cts) {
    series('CTS wall', t.cts.wall);
    series('CTS roof', t.cts.roof);
  }
  for (const [cls, r] of Object.entries(t.rtf)) {
    series(`RTF ${cls} solar`, r.solar);
    series(`RTF ${cls} nonsolar`, r.nonsolar);
  }
  for (const [k, v] of Object.entries(t.radiant)) if (!(v >= 0 && v <= 1)) throw new TableError(`radiant ${k}: 0–1`);
  if (!t.source) throw new TableError('The tables name no source.');
}
