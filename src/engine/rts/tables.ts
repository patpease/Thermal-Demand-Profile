/**
 * The tables RTS runs on: ASHRAE Handbook—Fundamentals (2021) Ch. 18's
 * radiant time factors (Tables 19 and 20, by zone construction, carpet and
 * % glass, and the interior-zone columns) and the radiant fraction of each
 * heat gain (Tables 1, 3 and 14). The numbers are transcribed in `ch18.ts`
 * and `model/ch18Gains.ts`; the choices among their rows are the owner's
 * (17 Oct 2026), stated per field below.
 *
 * CTS: the Handbook's Tables 16 and 17 are not transcribed; the tool's own
 * generated series for the envelope's assemblies are used (`cts.ts`,
 * `generated/cts.ts`, owner, 15 Oct 2026). Tables with their own `cts`
 * override them.
 */
import type { MassClass } from '../../model/types.ts';
import { PEOPLE_DEFAULT, TABLE_1_SOURCE, TABLE_3, TABLE_3_SOURCE, middle } from '../../model/ch18Gains.ts';
import { CH18_SOURCE, exteriorRtf, GLASS_PERCENTS, interiorRtf, TABLE_14 } from './ch18.ts';
import type { Carpet, RtsClass } from './ch18.ts';

/** 24 fractions summing to 1: the share of a heat gain appearing j hours later. */
export type Series24 = readonly number[];

export interface RtfPair {
  readonly solar: Series24;
  readonly nonsolar: Series24;
}

export interface RtsTables {
  /** Where the numbers came from: edition and table. */
  readonly source: string;
  /** CTS for the run's wall and roof. Absent: the tool's generated series. */
  readonly cts?: { readonly wall: Series24; readonly roof: Series24 };
  /** Exterior-zone RTF by class, carpet and the three printed % glass columns. */
  readonly exterior: Readonly<Record<RtsClass, Readonly<Record<Carpet, Readonly<Record<(typeof GLASS_PERCENTS)[number], RtfPair>>>>>>;
  /** Interior-zone (no exterior wall) nonsolar RTF by class and carpet. */
  readonly interior: Readonly<Record<RtsClass, Readonly<Record<Carpet, Series24>>>>;
  /** Radiant fraction of each heat gain, 0–1. */
  readonly radiant: {
    readonly people: number;
    readonly lighting: number;
    readonly equipment: number;
    readonly wallConduction: number;
    readonly roofConduction: number;
    /** Window conduction and diffuse sun through glass, by the glazing SHGC (Table 14). */
    readonly window: { readonly shgcAbove05: number; readonly otherwise: number };
    /** Beam sun through unshaded glass: all of it, on the solar RTF. */
    readonly solarBeam: number;
  };
}

/** The five ISO 13790 mass classes onto Ch. 18's three (owner, 17 Oct 2026). */
export const RTS_CLASS: Readonly<Record<MassClass, RtsClass>> = {
  'very-light': 'light',
  light: 'light',
  medium: 'medium',
  heavy: 'heavy',
  'very-heavy': 'heavy',
};

/** Linear in % glass between the printed 10/50/90 columns, held at the ends (owner, 17 Oct 2026). */
export function exteriorAt(t: RtsTables, cls: RtsClass, carpet: Carpet, glassPct: number): RtfPair {
  const g = Math.min(90, Math.max(10, glassPct));
  const [lo, hi] = g <= 50 ? ([10, 50] as const) : ([50, 90] as const);
  const f = (g - lo) / (hi - lo);
  const a = t.exterior[cls][carpet][lo];
  const b = t.exterior[cls][carpet][hi];
  const mix = (x: Series24, y: Series24) => x.map((v, j) => (1 - f) * v + f * y[j]!);
  return { solar: mix(a.solar, b.solar), nonsolar: mix(a.nonsolar, b.nonsolar) };
}

/** Table 14's window split for a glazing SHGC: above 0.5 one row, else the other. */
export const windowRadiant = (t: RtsTables, shgc: number): number => (shgc > 0.5 ? t.radiant.window.shgcAbove05 : t.radiant.window.otherwise);

const CLASSES: readonly RtsClass[] = ['light', 'medium', 'heavy'];
const CARPETS: readonly Carpet[] = ['carpet', 'no-carpet'];
const byClass = <T,>(f: (c: RtsClass, k: Carpet) => T) =>
  Object.fromEntries(CLASSES.map((c) => [c, Object.fromEntries(CARPETS.map((k) => [k, f(c, k)]))])) as Record<RtsClass, Record<Carpet, T>>;

const PENDANT_LED = TABLE_3.find((r) => r.category === 'Linear pendant LED fixture')!;

/** The Handbook's tables with the owner's choices (17 Oct 2026). */
export const RTS_TABLES: RtsTables = {
  source: `${CH18_SOURCE}; radiant fractions: Table 14, ${TABLE_1_SOURCE} (${PEOPLE_DEFAULT.activity}, low air velocity), ${TABLE_3_SOURCE} (${PENDANT_LED.category}, mid range)`,
  exterior: byClass((c, k) => Object.fromEntries(GLASS_PERCENTS.map((g) => [g, exteriorRtf(c, k, g)])) as unknown as Record<(typeof GLASS_PERCENTS)[number], RtfPair>),
  interior: byClass((c, k) => interiorRtf(c, k)),
  radiant: {
    people: PEOPLE_DEFAULT.radiantPct![0] / 100,
    lighting: middle(PENDANT_LED.radiativeFraction),
    // Table 14 gives 0.1–0.8 by equipment; the owner's default is office equipment without fan.
    equipment: TABLE_14.officeEquipmentWithoutFan,
    wallConduction: TABLE_14.wallsAndFloors,
    roofConduction: TABLE_14.roof,
    window: { shgcAbove05: TABLE_14.windows.shgcAbove05, otherwise: TABLE_14.windows.shgcBelow05 },
    solarBeam: TABLE_14.solarWithoutInteriorShading,
  },
};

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
  for (const c of CLASSES)
    for (const k of CARPETS) {
      for (const g of GLASS_PERCENTS) {
        series(`RTF ${c} ${k} ${g}% solar`, t.exterior[c][k][g].solar);
        series(`RTF ${c} ${k} ${g}% nonsolar`, t.exterior[c][k][g].nonsolar);
      }
      series(`RTF interior ${c} ${k}`, t.interior[c][k]);
    }
  const { window, ...r } = t.radiant;
  for (const [k, v] of Object.entries({ ...r, 'window (SHGC > 0.5)': window.shgcAbove05, window: window.otherwise }))
    if (!(v >= 0 && v <= 1)) throw new TableError(`radiant ${k}: 0–1`);
  if (!t.source) throw new TableError('The tables name no source.');
}
