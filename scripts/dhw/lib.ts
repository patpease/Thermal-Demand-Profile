/**
 * The commercial hot water default from PNNL's published 90.1-2019 prototype
 * results, the pure half. `extract-pnnl.ts` reads PNNL's packages into
 * data/dhw/pnnl-dhw.csv; `import.ts` turns that CSV into
 * src/model/generated/dhwPnnl.ts. No network and no files here, so
 * `tests/dhw-pnnl.test.ts` can hold the generated table to the CSV.
 *
 * Owner, 17 Oct 2026: the DHW default for COMMERCIAL types is PNNL's
 * published 90.1-2019 prototype result — the heat every water heater in the
 * building delivered on its use side over the year (EnergyPlus
 * WaterHeaterReportMonthly, "Water Heater Use Side Heat Transfer Energy"),
 * per m² of PNNL's total building area. It replaces ComStock's intensity,
 * which is zero for standalone retail and warehouses. Residential types keep
 * ResStock; the supermarket has no PNNL prototype and keeps ComStock.
 */
import { htmTables } from '../validate/pnnl-lib.ts';
import type { Rows } from '../validate/pnnl-lib.ts';
import type { BuildingTypeId } from '../../src/model/types.ts';
import { normaliseZone, ZONES } from '../../src/model/zones.ts';
import type { ClimateZone } from '../../src/model/zones.ts';

export const EDITION = '90.1-2019';
export const RETRIEVED = '2026-10-17';
export const PAGE_URL = 'https://www.energycodes.gov/prototype-building-models';
export const packageUrl = (prototype: string) => `https://www.energycodes.gov/sites/default/files/2023-10/ASHRAE901_${prototype}_STD2019.zip`;

/**
 * PNNL's prototype names, exactly as energycodes.gov's Table 1 links them
 * (ASHRAE901_<name>_STD2019.zip), checked 17 Oct 2026.
 */
export const PNNL_PROTOTYPES = [
  'OfficeSmall',
  'OfficeMedium',
  'OfficeLarge',
  'RetailStandalone',
  'RetailStripmall',
  'RestaurantSitDown',
  'RestaurantFastFood',
  'SchoolPrimary',
  'SchoolSecondary',
  'Hospital',
  'OutPatientHealthCare',
  'HotelSmall',
  'HotelLarge',
  'Warehouse',
] as const;
export type PnnlPrototype = (typeof PNNL_PROTOTYPES)[number];

/** PNNL's names as energycodes.gov's Table 1 labels them. */
export const PROTOTYPE_LABELS: Record<PnnlPrototype, string> = {
  OfficeSmall: 'Small Office',
  OfficeMedium: 'Medium Office',
  OfficeLarge: 'Large Office',
  RetailStandalone: 'Stand-alone Retail',
  RetailStripmall: 'Strip Mall',
  RestaurantSitDown: 'Sit-down Restaurant',
  RestaurantFastFood: 'Quick Service Restaurant',
  SchoolPrimary: 'Primary School',
  SchoolSecondary: 'Secondary School',
  Hospital: 'Hospital',
  OutPatientHealthCare: 'Outpatient Health Care',
  HotelSmall: 'Small Hotel',
  HotelLarge: 'Large Hotel',
  Warehouse: 'Warehouse',
};

/**
 * This tool's commercial type → the PNNL prototype(s) it takes its hot water
 * from (owner, 17 Oct 2026). Two prototypes are combined floor-area-weighted:
 * Σ delivered kWh ÷ Σ m², the same as one building of both. The supermarket
 * is absent: PNNL publishes no supermarket prototype, so it keeps ComStock.
 * The residential types are absent: they keep ResStock.
 */
export const TYPE_PROTOTYPES = {
  'office-small': ['OfficeSmall'],
  'office-large': ['OfficeMedium', 'OfficeLarge'],
  'retail-standalone': ['RetailStandalone'],
  'retail-stripmall': ['RetailStripmall'],
  restaurant: ['RestaurantSitDown', 'RestaurantFastFood'],
  'school-primary': ['SchoolPrimary'],
  'school-secondary': ['SchoolSecondary'],
  hospital: ['Hospital'],
  outpatient: ['OutPatientHealthCare'],
  hotel: ['HotelSmall', 'HotelLarge'],
  warehouse: ['Warehouse'],
} as const satisfies Partial<Record<BuildingTypeId, readonly PnnlPrototype[]>>;
export type PnnlType = keyof typeof TYPE_PROTOTYPES;

/**
 * The climate city PNNL simulated for each of this tool's zones, as the
 * package's file names and each output's own "CLIMATEZONE" title give it
 * (checked against every package, 17 Oct 2026). PNNL's 0A, 0B, 1B and 5C
 * cities have no zone here and are not read.
 */
export const ZONE_CITIES: Record<ClimateZone, string> = {
  '1A': 'Miami',
  '2A': 'Tampa',
  '2B': 'Tucson',
  '3A': 'Atlanta',
  '3B': 'ElPaso',
  '3C': 'SanDiego',
  '4A': 'NewYork',
  '4B': 'Albuquerque',
  '4C': 'Seattle',
  '5A': 'Buffalo',
  '5B': 'Denver',
  '6A': 'Rochester',
  '6B': 'GreatFalls',
  '7': 'InternationalFalls',
  '8': 'Fairbanks',
};

const J_PER_KWH = 3.6e6;

/**
 * The service water heaters in PNNL's 90.1-2019 prototypes, by the names
 * their WaterHeaterReportMonthly tables carry (every package read, 17 Oct
 * 2026): SWHSYS1 (the main system), SWH BOOSTER E (dishwasher booster,
 * its own tank fed at 60 °C), SWH LAUNDRY / LAUNDRY G, SWH SHOWER, and the
 * strip mall's GAS TANK1–7 (one per store). A name outside these stops the
 * extract until someone has read what it serves.
 */
const SERVICE_WATER_HEATER = /^(SWH[ A-Z0-9]* WATER HEATER|GAS TANK\d+)$/;

/**
 * Water heater objects that are not service hot water, and why — left out of
 * the sum.
 */
export const NOT_SERVICE_WATER: Record<string, string> = {
  'DUMMY WATER HEATER':
    'Hospital: a WaterHeater:Mixed used as a heat-recovery tank between the chiller heat-recovery loop (source side) and the HeatSys1 boiler hot water loop (use side) — space heating water, not service water; it adds no heat (total demand heat transfer ≈ 0).',
};

export interface DhwRow {
  readonly prototype: PnnlPrototype;
  readonly city: string;
  readonly zone: ClimateZone;
  /** m², PNNL's Total Building Area (the tool's gross floor area). */
  readonly totalArea: number;
  /** m², PNNL's Net Conditioned Building Area, recorded beside it. */
  readonly conditionedArea: number;
  readonly waterHeaters: number;
  /** kWh/yr, Σ over every water heater of its use-side heat transfer. */
  readonly deliveredKWh: number;
}

const cell = (rows: Rows, name: string, column: string): number => {
  const header = rows[0] ?? [];
  const i = header.indexOf(column);
  const row = rows.find((r) => r[0] === name);
  const v = i < 0 || !row ? NaN : Number(row[i]);
  if (!Number.isFinite(v)) throw new Error(`Not published as a number: ${name} ${column}`);
  return v;
};

/**
 * One prototype × city, from PNNL's `.table.htm`. Null when the output names
 * a zone this tool does not carry (0A, 0B, 1B, 5C). Throws when the city's
 * zone disagrees with ZONE_CITIES, or when a water heater's use side has
 * no annual figure — never a guess.
 */
export function dhwFromTable(prototype: PnnlPrototype, city: string, html: string): DhwRow | null {
  const m = /NAMEHOLDERMONTHLYSUMMARY CLIMATEZONE ([0-9A-C]+)/.exec(html);
  if (!m) throw new Error(`${prototype} ${city}: no ASHRAE 169 zone named in the output`);
  const zone = ['0A', '0B', '1B', '5C'].includes(m[1]!) ? null : normaliseZone(m[1]!);
  if (!zone) return null;
  if (ZONE_CITIES[zone] !== city) throw new Error(`${prototype}: ${city} is zone ${zone}, but ZONE_CITIES gives ${ZONE_CITIES[zone]}`);
  const t = htmTables(html);
  const area = t.get('Annual Building Utility Performance Summary_Entire Facility_Building Area');
  if (!area) throw new Error(`${prototype} ${city}: no Building Area table`);
  const column = 'WATER HEATER USE SIDE HEAT TRANSFER ENERGY [J]';
  const heaters: number[] = [];
  for (const [name, rows] of t) {
    if (!name.startsWith('WaterHeaterReportMonthly_')) continue;
    const heater = name.replace(/^WaterHeaterReportMonthly_/, '').replace(/_Custom Monthly Report$/, '');
    if (heater in NOT_SERVICE_WATER) continue;
    if (!SERVICE_WATER_HEATER.test(heater)) throw new Error(`${prototype} ${city}: water heater "${heater}" is neither a known service water heater nor excluded — read the .idf and decide`);
    heaters.push(cell(rows, 'Annual Sum or Average', column));
  }
  if (heaters.length === 0) throw new Error(`${prototype} ${city}: no WaterHeaterReportMonthly table`);
  // EnergyPlus reports the use side as heat leaving the tank: every heater carries one sign.
  if (heaters.some((h) => h > 0) && heaters.some((h) => h < 0)) throw new Error(`${prototype} ${city}: water heaters' use side has mixed signs`);
  return {
    prototype,
    city,
    zone,
    totalArea: cell(area, 'Total Building Area', 'Area [m2]'),
    conditionedArea: cell(area, 'Net Conditioned Building Area', 'Area [m2]'),
    waterHeaters: heaters.length,
    deliveredKWh: Math.abs(heaters.reduce((a, b) => a + b, 0)) / J_PER_KWH,
  };
}

// ---------------------------------------------------------------------------
// The CSV: data/dhw/pnnl-dhw.csv.

export const CSV_HEADER = ['prototype', 'city', 'zone', 'total_area_m2', 'conditioned_area_m2', 'water_heaters', 'delivered_dhw_kwh_per_yr', 'dhw_kwh_per_m2_yr'] as const;

export function toCsv(rows: readonly DhwRow[]): string {
  // The intensity is computed from the columns as written, so the CSV reads the same as the table made from it.
  const lines = rows.map((r) => {
    const area = r.totalArea.toFixed(2);
    const kWh = r.deliveredKWh.toFixed(1);
    return [r.prototype, r.city, r.zone, area, r.conditionedArea.toFixed(2), r.waterHeaters, kWh, (Number(kWh) / Number(area)).toFixed(3)].join(',');
  });
  return `${CSV_HEADER.join(',')}\n${lines.join('\n')}\n`;
}

export function parseCsv(text: string): DhwRow[] {
  const [head, ...lines] = text.trim().split(/\r?\n/);
  if (head !== CSV_HEADER.join(',')) throw new Error(`Unexpected CSV header: ${head}`);
  return lines.map((line, i) => {
    const c = line.split(',');
    const prototype = c[0] as PnnlPrototype;
    if (!PNNL_PROTOTYPES.includes(prototype)) throw new Error(`Row ${i + 2}: unknown prototype ${c[0]}`);
    const zone = normaliseZone(c[2] ?? '');
    if (!zone || zone !== c[2]) throw new Error(`Row ${i + 2}: unknown zone ${c[2]}`);
    const n = (s: string | undefined, what: string) => {
      const v = Number(s);
      if (s === undefined || s === '' || !Number.isFinite(v) || v < 0) throw new Error(`Row ${i + 2}: ${what} is not a number`);
      return v;
    };
    return {
      prototype,
      city: c[1]!,
      zone,
      totalArea: n(c[3], 'total area'),
      conditionedArea: n(c[4], 'conditioned area'),
      waterHeaters: n(c[5], 'water heaters'),
      deliveredKWh: n(c[6], 'delivered DHW'),
    };
  });
}

// ---------------------------------------------------------------------------
// The table the tool reads: type × zone.

export interface DhwPnnlEntry {
  /** kWh per m² of floor per year, delivered (use side), to four figures. */
  readonly kWhPerM2: number;
  readonly prototypes: readonly PnnlPrototype[];
  readonly city: string;
}

export type DhwPnnlTable = Record<PnnlType, Partial<Record<ClimateZone, DhwPnnlEntry>>>;

/** A cell is left out when any of its prototypes is missing that city: the tool then keeps ComStock and says so. */
export function dhwTable(rows: readonly DhwRow[]): { table: DhwPnnlTable; missing: string[] } {
  const missing: string[] = [];
  const table = {} as DhwPnnlTable;
  for (const [type, prototypes] of Object.entries(TYPE_PROTOTYPES) as [PnnlType, readonly PnnlPrototype[]][]) {
    table[type] = {};
    for (const zone of ZONES) {
      const found = prototypes.map((p) => rows.find((r) => r.prototype === p && r.zone === zone));
      if (found.some((r) => !r)) {
        missing.push(`${type} ${zone} (${prototypes.filter((_, i) => !found[i]).join(', ')} ${ZONE_CITIES[zone]})`);
        continue;
      }
      const kWh = found.reduce((a, r) => a + r!.deliveredKWh, 0);
      const m2 = found.reduce((a, r) => a + r!.totalArea, 0);
      table[type][zone] = { kWhPerM2: Number((kWh / m2).toPrecision(4)), prototypes, city: ZONE_CITIES[zone] };
    }
  }
  return { table, missing };
}

export function renderDhwPnnl(table: DhwPnnlTable, missing: readonly string[]): string {
  const combined = Object.entries(TYPE_PROTOTYPES)
    .filter(([, p]) => p.length > 1)
    .map(([t, p]) => `${t} = ${p.join(' + ')}`)
    .join('; ');
  return `/**
 * GENERATED by scripts/dhw/import.ts from data/dhw/pnnl-dhw.csv — do not
 * edit. Re-run \`npm run import:dhw\` (and \`npm run dhw:extract-pnnl\` for a
 * new PNNL release). Source: data/dhw/SOURCE.md.
 *
 * PNNL / U.S. DOE Building Energy Codes Program, ASHRAE ${EDITION} commercial
 * prototype building models (EnergyPlus), published results (.table.htm),
 * ${PAGE_URL}, retrieved ${RETRIEVED}.
 *
 * Per commercial type × climate zone: annual service hot water DELIVERED,
 * kWh per m² of total building area per year — Σ over every water heater in
 * the prototype of its use-side heat transfer (WaterHeaterReportMonthly),
 * on PNNL's TMY3 year for the zone's city. Types on two prototypes are
 * combined floor-area-weighted (Σ kWh ÷ Σ m²): ${combined}.
 * The supermarket (no PNNL prototype) and the residential types are not
 * here: they keep ComStock / ResStock.
 * Cells missing from PNNL's files (fall back to ComStock): ${missing.length ? missing.join(', ') : 'none'}.
 */
import type { BuildingTypeId } from '../types';
import type { ClimateZone } from '../zones';

export interface DhwPnnlEntry {
  readonly kWhPerM2: number;
  readonly prototypes: readonly string[];
  readonly city: string;
}

export const DHW_PNNL_SOURCE = ${JSON.stringify(`PNNL ASHRAE ${EDITION}`)};

export const DHW_PNNL: Readonly<Partial<Record<BuildingTypeId, Readonly<Partial<Record<ClimateZone, DhwPnnlEntry>>>>>> = ${JSON.stringify(table, null, 1)};
`;
}
