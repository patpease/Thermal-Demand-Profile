/**
 * ASHRAE Handbook—Fundamentals 2021, Ch. 18, Tables 19–21: the
 * representative radiant time factors (RTF), transcribed by hand from the
 * owner's copy (17 Oct 2026). Rows are printed exactly as the page prints
 * them — hour 0 to 23, percent — so they can be proofread against it;
 * `tests/ch18.test.ts` holds every column to the page's 100.
 *
 * Table 19 (nonsolar) columns, left to right: light, medium, heavy; each
 * with carpet then no carpet; each at 10, 50, 90% glass — then the six
 * interior-zone columns (light, medium, heavy; with, then no carpet).
 * Table 20 (solar) is the same eighteen exterior columns, no interior zones.
 */

export const CH18_SOURCE = 'ASHRAE Handbook—Fundamentals (2021), Ch. 18, Tables 19 and 20';

export type RtsClass = 'light' | 'medium' | 'heavy';
export type Carpet = 'carpet' | 'no-carpet';
export const GLASS_PERCENTS = [10, 50, 90] as const;
export type GlassPercent = (typeof GLASS_PERCENTS)[number];

/** Table 21, the zone each class stands for. */
export const CH18_ZONES: Readonly<Record<RtsClass, { readonly wall: string; readonly roof: string; readonly partitions: string; readonly floor: string }>> = {
  light: {
    wall: 'Steel siding, 2 in. insulation, air space, 3/4 in. gyp.',
    roof: '4 in. LW concrete, ceiling air space, acoustic tile',
    partitions: '3/4 in. gyp., air space, 3/4 in. gyp.',
    floor: 'Acoustic tile, ceiling air space, 4 in. LW concrete',
  },
  medium: {
    wall: '4 in. face brick, 2 in. insulation, air space, 3/4 in. gyp.',
    roof: '4 in. HW concrete, ceiling air space, acoustic tile',
    partitions: '3/4 in. gyp., air space, 3/4 in. gyp.',
    floor: 'Acoustic tile, ceiling air space, 4 in. HW concrete',
  },
  heavy: {
    wall: '4 in. face brick, 8 in. HW concrete, air space, 2 in. insulation, 3/4 in. gyp.',
    roof: '8 in. HW concrete, ceiling air space, acoustic tile',
    partitions: '3/4 in. gyp., 8 in. HW concrete block, 3/4 in. gyp.',
    floor: 'Acoustic tile, ceiling air space, 8 in. HW concrete',
  },
};
/** Table 21: furnishings in every class. */
export const CH18_FURNISHINGS = '1 in. wood @ 50% of floor area';

// prettier-ignore
const TABLE_19 = `
47 50 53 41 43 46  46 49 52 31 33 35  34 38 42 22 25 28  46 40 46 31 33 21
19 18 17 20 19 19  18 17 16 17 16 15   9  9  9 10  9  9  19 20 18 17  9  9
11 10  9 12 11 11  10  9  8 11 10 10   6  6  5  6  6  6  11 12 10 11  6  6
 6  6  5  8  7  7   6  5  5  8  7  7   4  4  4  5  5  5   6  8  6  8  5  5
 4  4  3  5  5  5   4  3  3  6  5  5   4  4  4  5  5  4   4  5  3  6  4  5
 3  3  2  4  3  3   2  2  2  4  4  4   4  3  3  4  4  4   3  4  2  4  4  4
 2  2  2  3  3  2   2  2  2  4  3  3   3  3  3  4  4  4   2  3  2  4  3  4
 2  1  1  2  2  2   1  1  1  3  3  3   3  3  3  4  4  4   2  2  1  3  3  4
 1  1  1  1  1  1   1  1  1  3  2  2   3  3  3  4  3  3   1  1  1  3  3  4
 1  1  1  1  1  1   1  1  1  2  2  2   3  3  2  3  3  3   1  1  1  2  3  3
 1  1  1  1  1  1   1  1  1  2  2  2   3  2  2  3  3  3   1  1  1  2  3  3
 1  1  1  1  1  1   1  1  1  2  2  2   2  2  2  3  3  3   1  1  1  2  2  3
 1  1  1  1  1  1   1  1  1  1  1  1   2  2  2  3  3  3   1  1  1  1  2  3
 1  1  1  0  1  0   1  1  1  1  1  1   2  2  2  3  3  2   1  1  1  1  2  3
 0  0  1  0  1  0   1  1  1  1  1  1   2  2  2  3  2  2   1  0  1  1  2  3
 0  0  1  0  0  0   1  1  1  1  1  1   2  2  2  2  2  2   0  0  1  1  2  3
 0  0  0  0  0  0   1  1  1  1  1  1   2  2  2  2  2  2   0  0  1  1  2  3
 0  0  0  0  0  0   1  1  1  1  1  1   2  2  2  2  2  2   0  0  1  1  2  2
 0  0  0  0  0  0   1  1  1  1  1  1   2  2  1  2  2  2   0  0  1  1  2  2
 0  0  0  0  0  0   0  1  0  0  1  1   2  2  1  2  2  2   0  0  1  0  2  2
 0  0  0  0  0  0   0  0  0  0  1  1   2  1  1  2  2  2   0  0  0  0  2  2
 0  0  0  0  0  0   0  0  0  0  1  1   2  1  1  2  2  2   0  0  0  0  2  2
 0  0  0  0  0  0   0  0  0  0  1  0   1  1  1  2  2  2   0  0  0  0  1  2
 0  0  0  0  0  0   0  0  0  0  0  0   1  1  1  2  2  1   0  0  0  0  1  2
`;

// prettier-ignore
const TABLE_20 = `
53 55 56 44 45 46  52 54 55 28 29 29  47 49 51 26 27 28
17 17 17 19 20 20  16 16 15 15 15 15  11 12 12 12 13 13
 9  9  9 11 11 11   8  8  8 10 10 10   6  6  6  7  7  7
 5  5  5  7  7  7   5  4  4  7  7  7   4  4  3  5  5  5
 3  3  3  5  5  5   3  3  3  6  6  6   3  3  3  4  4  4
 2  2  2  3  3  3   2  2  2  5  5  5   2  2  2  4  4  4
 2  2  2  3  2  2   2  1  1  4  4  4   2  2  2  3  3  3
 1  1  1  2  2  2   1  1  1  4  3  3   2  2  2  3  3  3
 1  1  1  1  1  1   1  1  1  3  3  3   2  2  2  3  3  3
 1  1  1  1  1  1   1  1  1  3  3  3   2  2  2  3  3  3
 1  1  1  1  1  1   1  1  1  2  2  2   2  2  2  3  3  3
 1  1  1  1  1  1   1  1  1  2  2  2   2  2  1  3  3  2
 1  1  1  1  1  0   1  1  1  2  2  2   2  1  1  2  2  2
 1  1  0  1  0  0   1  1  1  2  2  2   2  1  1  2  2  2
 1  0  0  0  0  0   1  1  1  1  1  1   2  1  1  2  2  2
 1  0  0  0  0  0   1  1  1  1  1  1   1  1  1  2  2  2
 0  0  0  0  0  0   1  1  1  1  1  1   1  1  1  2  2  2
 0  0  0  0  0  0   1  1  1  1  1  1   1  1  1  2  2  2
 0  0  0  0  0  0   1  1  1  1  1  1   1  1  1  2  2  2
 0  0  0  0  0  0   0  0  0  1  1  1   1  1  1  2  2  2
 0  0  0  0  0  0   0  0  0  1  1  1   1  1  1  2  2  2
 0  0  0  0  0  0   0  0  0  0  0  0   1  1  1  2  2  2
 0  0  0  0  0  0   0  0  0  0  0  0   1  1  1  2  1  1
 0  0  0  0  0  0   0  0  0  0  0  0   1  1  1  2  1  1
`;

/** The printed table as columns of percent, hour 0 first. */
export function columns(table: string): number[][] {
  const rows = table.trim().split('\n').map((l) => l.trim().split(/\s+/).map(Number));
  return rows[0]!.map((_, c) => rows.map((r) => r[c]!));
}

export const NONSOLAR_COLUMNS = columns(TABLE_19);
export const SOLAR_COLUMNS = columns(TABLE_20);

const CLASSES: readonly RtsClass[] = ['light', 'medium', 'heavy'];
const CARPETS: readonly Carpet[] = ['carpet', 'no-carpet'];
const exteriorIndex = (cls: RtsClass, carpet: Carpet, glass: GlassPercent) =>
  CLASSES.indexOf(cls) * 6 + CARPETS.indexOf(carpet) * 3 + GLASS_PERCENTS.indexOf(glass);

const fractions = (pct: readonly number[]) => pct.map((p) => p / 100);

/** An exterior zone's RTF: Tables 19 and 20 as fractions. */
export function exteriorRtf(cls: RtsClass, carpet: Carpet, glass: GlassPercent): { solar: number[]; nonsolar: number[] } {
  const i = exteriorIndex(cls, carpet, glass);
  return { solar: fractions(SOLAR_COLUMNS[i]!), nonsolar: fractions(NONSOLAR_COLUMNS[i]!) };
}

/** An interior zone's nonsolar RTF (Table 19's last six columns). */
export function interiorRtf(cls: RtsClass, carpet: Carpet): number[] {
  return fractions(NONSOLAR_COLUMNS[18 + CLASSES.indexOf(cls) * 2 + CARPETS.indexOf(carpet)]!);
}

/**
 * Table 14, Recommended Radiative/Convective Splits for Internal Heat Gains
 * (source: Nigusse 2007). Radiative fraction as printed; convective is
 * 1 − radiative. A range is [low, high]; `see` names where the Handbook
 * sends the reader instead of giving a number.
 */
export const TABLE_14 = {
  source: 'ASHRAE Handbook—Fundamentals (2021), Ch. 18, Table 14 (Nigusse 2007)',
  occupantsTypicalOffice: 0.6,
  equipment: [0.1, 0.8] as const,
  officeEquipmentWithFan: 0.1,
  officeEquipmentWithoutFan: 0.3,
  lighting: { see: 'Table 3' },
  wallsAndFloors: 0.46,
  roof: 0.6,
  /** Conduction through windows, by the glazing's SHGC. */
  windows: { shgcAbove05: 0.33, shgcBelow05: 0.46 },
  solarWithoutInteriorShading: 1.0,
  solarWithInteriorShading: { see: 'Ch. 15, Tables 14A to 14G' },
  infiltration: 0.0,
} as const;

/** Table 14: windows' conduction radiant fraction for a glazing SHGC. */
export const windowConductionRadiant = (shgc: number): number =>
  shgc > 0.5 ? TABLE_14.windows.shgcAbove05 : TABLE_14.windows.shgcBelow05;
