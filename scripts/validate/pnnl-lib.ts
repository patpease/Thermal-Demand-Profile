/**
 * The PNNL check, the pure half: read what PNNL publishes for a DOE
 * commercial prototype, build this tool's input from it, convert PNNL's
 * results to loads, compare, and write the report. No network and no files —
 * `pnnl.ts` does those — so `tests/validate-pnnl.test.ts` can test every step
 * on a few inline rows.
 *
 * What PNNL publishes (energycodes.gov, "Prototype Building Models"): for
 * each prototype × 90.1 edition × climate city, the EnergyPlus input (.idf)
 * AND its tabular output (.table.htm), simulated on the TMY3 file PNNL also
 * publishes. The output is the published RESULT this check compares against;
 * nothing is simulated here (owner, 17 Oct 2026: option (b), no EnergyPlus).
 *
 * Two readings of PNNL's heating, cooling and hot water, side by side:
 *
 *  - DELIVERED: the heat the coils and the water heater actually moved, as
 *    the output reports it (CoilReportMonthly, WaterHeaterReportMonthly). A
 *    thermal quantity, no efficiency assumed.
 *  - FUEL × EFFICIENCY: the end-use energy (Annual Building Utility
 *    Performance Summary) times the nominal efficiency PNNL's own Equipment
 *    Summary prints for that equipment — the AutoBEM check's method, kept so
 *    the two checks read alike. Nominal efficiencies are rated-point values,
 *    so this reading is the rougher of the two; the report shows how rough.
 *
 * Every input value comes from the published output or input; what the tool
 * cannot take, and what PNNL does not publish in a form the tool takes, is
 * listed in the report's gaps, never filled with a plausible number (rule 8).
 */
import type { WeatherYear } from '@peasestudio/weather';

import type { Metrics } from '../../src/engine/metrics.ts';
import { INFILTRATION_DESIGN_PRESSURE_FACTOR } from '../../src/engine/terms.ts';
import { INDOOR_RH, SUPPLY_AIR_C, TOOL_CHOICES } from '../../src/model/project.ts';
import type { BuildingInput, BuildingTypeId, Orientation, TypeParams } from '../../src/model/types.ts';
import { ORIENTATIONS } from '../../src/model/types.ts';
import type { ClimateZone } from '../../src/model/zones.ts';
import { normaliseZone } from '../../src/model/zones.ts';

// ---------------------------------------------------------------------------
// What was used, and from where.

export const RETRIEVED = '2026-10-17';
export const EDITION = '90.1-2019';

export const SOURCES = {
  page: {
    title: 'Prototype Building Models — Commercial, Table 1: ANSI/ASHRAE/IES Standard 90.1 Prototype Building Models (U.S. DOE Building Energy Codes Program; models by PNNL, EnergyPlus 22.1.0)',
    url: 'https://www.energycodes.gov/prototype-building-models',
  },
  weather: {
    title: 'Table 4: TMY3 Weather Files (the EPWs the prototypes were simulated on)',
    url: 'https://www.energycodes.gov/sites/default/files/2023-10/ASHRAE901_epw.zip',
  },
  scorecards: {
    title: 'PNNL_Prototype_Scorecards.xlsx (input summary; carried in every package, not read by this check)',
    url: 'https://www.energycodes.gov/sites/default/files/2023-10/PNNL_Prototype_Scorecards.xlsx',
  },
} as const;

export const packageUrl = (prototype: string) => `https://www.energycodes.gov/sites/default/files/2023-10/ASHRAE901_${prototype}_STD2019.zip`;

/** PNNL's prototype name → this tool's type. Only types run here. */
export const PROTOTYPES = {
  OfficeMedium: { tool: 'office-large', label: 'Medium office' },
  RetailStandalone: { tool: 'retail-standalone', label: 'Stand-alone retail' },
} as const satisfies Record<string, { tool: BuildingTypeId; label: string }>;
export type Prototype = keyof typeof PROTOTYPES;

/** PNNL's climate city → the TMY3 file in ASHRAE901_epw.zip. */
export const CITIES = {
  Buffalo: 'USA_NY_Buffalo.Niagara.Intl.AP.725280_TMY3.epw',
  Atlanta: 'USA_GA_Atlanta-Hartsfield.Jackson.Intl.AP.722190_TMY3.epw',
  Tucson: 'USA_AZ_Tucson-Davis-Monthan.AFB.722745_TMY3.epw',
} as const;
export type City = keyof typeof CITIES;

// ---------------------------------------------------------------------------
// Reading the EnergyPlus tabular output.

export type Rows = readonly (readonly string[])[];

const decode = (s: string) =>
  s
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/g, ' ')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#(\d+);/g, (_, d: string) => String.fromCharCode(Number(d)))
    .replace(/&amp;/g, '&')
    .trim();

/**
 * Every table in an EnergyPlus `.table.htm`, keyed by the `FullName` comment
 * EnergyPlus writes before each one ("Report_For_Table").
 */
export function htmTables(html: string): Map<string, Rows> {
  const out = new Map<string, Rows>();
  const re = /<!-- FullName:([\s\S]*?)-->\s*<table[^>]*>([\s\S]*?)<\/table>/g;
  for (const m of html.matchAll(re)) {
    const rows = [...m[2]!.matchAll(/<tr>([\s\S]*?)<\/tr>/g)].map((r) => [...r[1]!.matchAll(/<td[^>]*>([\s\S]*?)<\/td>/g)].map((c) => decode(c[1]!)));
    out.set(m[1]!.trim(), rows);
  }
  return out;
}

export function table(tables: Map<string, Rows>, name: string): Rows {
  const t = tables.get(name);
  if (!t) throw new Error(`The published output has no table "${name}"`);
  return t;
}

/** A table as records: the first row is the header, the first cell the row's name. */
export function records(rows: Rows): { name: string; get: (column: string) => string }[] {
  const header = rows[0] ?? [];
  return rows.slice(1).map((r) => ({
    name: r[0] ?? '',
    get: (column: string) => {
      const i = header.indexOf(column);
      if (i < 0) throw new Error(`No column "${column}" (have: ${header.filter(Boolean).join(', ')})`);
      return r[i] ?? '';
    },
  }));
}

/** EnergyPlus prints "0.196009E+12" as readily as "243.18". Blank is NaN. */
export const num = (s: string | undefined): number => (s === undefined || s.trim() === '' ? NaN : Number(s));

const must = (v: number, what: string): number => {
  if (!Number.isFinite(v)) throw new Error(`Not published as a number: ${what}`);
  return v;
};

// ---------------------------------------------------------------------------
// Reading the EnergyPlus input, for the few values the output does not print.

/** Every object of one class: its fields, comments stripped, the class name dropped. */
export function idfObjects(idf: string, className: string): string[][] {
  const text = idf
    .split(/\r?\n/)
    .map((l) => l.replace(/!.*$/, ''))
    .join('\n');
  const want = className.toLowerCase();
  const out: string[][] = [];
  for (const chunk of text.split(';')) {
    const fields = chunk.split(',').map((f) => f.trim());
    if ((fields[0] ?? '').toLowerCase() === want) out.push(fields.slice(1));
  }
  return out;
}

// ---------------------------------------------------------------------------
// The published facts for one prototype × city.

const J_PER_KWH = 3.6e6;
const J_PER_GJ = 1e9;

export interface PublishedFacts {
  readonly prototype: Prototype;
  readonly city: City;
  readonly zone: ClimateZone;
  readonly weatherFile: string;
  readonly engine: string;
  /** m². */
  readonly gfa: number;
  readonly groundFloorArea: number;
  readonly storeys: number;
  /** m, the slab's exposed perimeter (Construction:FfactorGroundFloor). */
  readonly exposedPerimeter: number;
  /** m². */
  readonly wallGross: Readonly<Record<Orientation, number>>;
  readonly windowArea: Readonly<Record<Orientation, number>>;
  readonly skylightArea: number;
  /** W/m²K, area-weighted, with films (Envelope Summary). */
  readonly uWall: number;
  readonly uRoof: number;
  readonly uGround: number;
  readonly uWindow: number;
  readonly shgc: number;
  readonly wallReflectance: number;
  readonly roofReflectance: number;
  /** W/m·K, perimeter-weighted. */
  readonly slabF: number;
  /** W/m², whole building (Input Verification, Zone Summary "Total"). */
  readonly lighting: number;
  readonly plugProcess: number;
  readonly areaPerPerson: number;
  /** m³/s per m² of GFA: design zone outdoor air (DesignSpecification:OutdoorAir) over the floor. */
  readonly outdoorAirPerArea: number;
  /** m³ of infiltration over the year (Outdoor Air Details). */
  readonly infiltrationAnnualM3: number;
  /** Air-side heat recovery the output reports, J (zero means none modelled). */
  readonly heatRecoveryJ: number;
  readonly efficiency: {
    /** Capacity-weighted nominal efficiencies from the Equipment Summary. */
    readonly fuelHeating: number | null;
    readonly electricHeating: number | null;
    /** Gross rated COP of the DX cooling coils, capacity-weighted. */
    readonly coolingCop: number | null;
    readonly waterHeater: number | null;
    readonly notes: readonly string[];
  };
  /** GJ, energy in (Annual Building Utility Performance Summary, End Uses). */
  readonly energy: { readonly heatingElectric: number; readonly heatingGas: number; readonly coolingElectric: number; readonly dhwElectric: number; readonly dhwGas: number };
  /** J, heat moved: coils and the water heater's use side. */
  readonly delivered: { readonly heating: number; readonly coolingTotal: number; readonly coolingSensible: number; readonly dhw: number };
  /** W, autosized (sizing factors given). */
  readonly sizing: {
    readonly heatingCoilCapacity: number;
    readonly coolingCoilCapacity: number;
    readonly zoneHeatingDesign: number;
    readonly zoneCoolingDesign: number;
    readonly heatingFactor: number;
    readonly coolingFactor: number;
  };
  /** The design days PNNL sized on. */
  readonly designDays: { readonly heating: { readonly name: string; readonly dryBulb: number }; readonly cooling: { readonly name: string; readonly dryBulb: number; readonly range: number } };
  readonly supplyAirC: number | null;
}

const ORIENTATION_COLUMNS: Record<Orientation, string> = {
  N: 'North (315 to 45 deg)',
  E: 'East (45 to 135 deg)',
  S: 'South (135 to 225 deg)',
  W: 'West (225 to 315 deg)',
};

const weighted = (items: readonly { w: number; v: number }[], what: string) => {
  const w = items.reduce((a, x) => a + x.w, 0);
  if (!(w > 0)) throw new Error(`Nothing to weight for ${what}`);
  return items.reduce((a, x) => a + x.w * x.v, 0) / w;
};

/** The value of a row's "Annual Sum or Average" for one column, summed over every table matching `prefix`. */
function annualSum(tables: Map<string, Rows>, prefix: string, column: string): number {
  let total = 0;
  let found = 0;
  for (const [name, rows] of tables) {
    if (!name.startsWith(prefix)) continue;
    const header = rows[0] ?? [];
    const i = header.indexOf(column);
    if (i < 0) continue;
    const row = rows.find((r) => r[0] === 'Annual Sum or Average');
    total += must(num(row?.[i]), `${name} ${column}`);
    found++;
  }
  if (found === 0) throw new Error(`No "${prefix}…" table has "${column}"`);
  return total;
}

export function publishedFacts(prototype: Prototype, city: City, html: string, idf: string): PublishedFacts {
  const t = htmTables(html);
  const general = new Map(records(table(t, 'Input Verification and Results Summary_Entire Facility_General')).map((r) => [r.name, r.get('Value')]));
  // PNNL names the ASHRAE 169 zone in a placeholder report's title: "NAMEHOLDERMONTHLYSUMMARY CLIMATEZONE 5A".
  const zoneMatch = /Report:<b>\s*NAMEHOLDERMONTHLYSUMMARY CLIMATEZONE ([0-9A-C]+)\s*<\/b>/.exec(html);
  const zone = normaliseZone(zoneMatch?.[1] ?? '');
  if (!zone) throw new Error('No ASHRAE 169 zone named in the output');

  const area = new Map(records(table(t, 'Annual Building Utility Performance Summary_Entire Facility_Building Area')).map((r) => [r.name, num(r.get('Area [m2]'))]));
  const gfa = must(area.get('Total Building Area') ?? NaN, 'Total Building Area');

  // Slab: F-factor constructions carry the floor area and exposed perimeter.
  const slabs = idfObjects(idf, 'Construction:FfactorGroundFloor').map((f) => ({ f: num(f[1]), area: num(f[2]), perimeter: num(f[3]) }));
  if (slabs.length === 0) throw new Error('No Construction:FfactorGroundFloor in the input');
  const groundFloorArea = slabs.reduce((a, s) => a + s.area, 0);
  const exposedPerimeter = slabs.reduce((a, s) => a + s.perimeter, 0);
  const storeys = Math.round(gfa / groundFloorArea);
  if (Math.abs(storeys * groundFloorArea - gfa) > 0.01 * gfa) throw new Error(`Floors are not equal: GFA ${gfa} m² over a ${groundFloorArea} m² slab`);
  const slabF = weighted(
    slabs.filter((s) => s.perimeter > 0).map((s) => ({ w: s.perimeter, v: s.f })),
    'slab F-factor',
  );

  // Walls and windows by orientation.
  const wwr = new Map(records(table(t, 'Input Verification and Results Summary_Entire Facility_Window-Wall Ratio')).map((r) => [r.name, r]));
  const byOrientation = (row: string) =>
    Object.fromEntries(ORIENTATIONS.map((o) => [o, must(num(wwr.get(row)?.get(ORIENTATION_COLUMNS[o])), `${row} ${o}`)])) as Record<Orientation, number>;
  const wallGross = byOrientation('Gross Wall Area [m2]');
  const windowArea = byOrientation('Window Opening Area [m2]');

  // Opaque envelope, area-weighted U with films.
  const opaque = records(table(t, 'Envelope Summary_Entire Facility_Opaque Exterior')).map((r) => ({
    tilt: num(r.get('Tilt [deg]')),
    area: num(r.get('Net Area [m2]')),
    u: num(r.get('U-Factor with Film [W/m2-K]')),
    reflectance: num(r.get('Reflectance')),
  }));
  const of = (pick: (tilt: number) => boolean) => opaque.filter((s) => pick(s.tilt) && s.area > 0);
  const walls = of((x) => x > 45 && x < 135);
  const roofs = of((x) => x <= 45);
  const floors = of((x) => x >= 135);

  // Fenestration: vertical windows and skylights apart.
  const fen = records(table(t, 'Envelope Summary_Entire Facility_Exterior Fenestration')).filter((r) => !/Total or Average$/.test(r.name) && r.name !== '');
  const glass = fen.map((r) => {
    const assemblyU = num(r.get('Assembly U-Factor [W/m2-K]'));
    const assemblyShgc = num(r.get('Assembly SHGC'));
    return {
      tilt: num(r.get('Tilt [deg]')),
      area: num(r.get('Area of Multiplied Openings [m2]')),
      u: Number.isFinite(assemblyU) ? assemblyU : num(r.get('Glass U-Factor [W/m2-K]')),
      shgc: Number.isFinite(assemblyShgc) ? assemblyShgc : num(r.get('Glass SHGC')),
    };
  });
  const windows = glass.filter((g) => g.tilt > 45);
  const skylightArea = glass.filter((g) => g.tilt <= 45).reduce((a, g) => a + g.area, 0);

  // Internal loads, whole building.
  const zones = records(table(t, 'Input Verification and Results Summary_Entire Facility_Zone Summary'));
  const total = zones.find((z) => z.name === 'Total');
  if (!total) throw new Error('No Total row in the Zone Summary');
  const counted = zones.filter((z) => !/Total$/.test(z.name) && z.get('Part of Total Floor Area (Y/N)') === 'Yes');

  // Design outdoor air: each counted zone's DesignSpecification:OutdoorAir.
  const dsoa = new Map(idfObjects(idf, 'DesignSpecification:OutdoorAir').map((f) => [(f[0] ?? '').toUpperCase(), f]));
  let voz = 0;
  for (const z of counted) {
    const spec = dsoa.get(`SZ DSOA ${z.name}`.toUpperCase());
    if (!spec) throw new Error(`No outdoor-air specification for zone ${z.name}`);
    const method = (spec[1] ?? '').toLowerCase();
    const zoneArea = num(z.get('Area [m2]'));
    const people = zoneArea / num(z.get('People [m2 per person]'));
    const perPerson = num(spec[2]) || 0;
    const perArea = num(spec[3]) || 0;
    if (method !== 'flow/area' && method !== 'sum' && method !== 'flow/person') throw new Error(`Outdoor-air method "${spec[1]}" is not read here`);
    voz += (method === 'flow/person' ? 0 : perArea * zoneArea) + (method === 'flow/area' ? 0 : perPerson * (Number.isFinite(people) ? people : 0));
  }

  const infiltration = records(table(t, 'Outdoor Air Details_Entire Facility_Total Outdoor Air by Zone')).find((r) => r.name === 'Total Facility');
  const hx = [...t.keys()].filter((k) => k.startsWith('AirLoopSystemComponentLoadsMonthly_'));
  const heatRecoveryJ =
    hx.length === 0
      ? 0
      : annualSum(t, 'AirLoopSystemComponentLoadsMonthly_', 'AIR SYSTEM HEAT EXCHANGER TOTAL HEATING ENERGY [J]') +
        annualSum(t, 'AirLoopSystemComponentLoadsMonthly_', 'AIR SYSTEM HEAT EXCHANGER TOTAL COOLING ENERGY [J]');

  // Equipment efficiencies, capacity-weighted.
  const notes: string[] = [];
  const heatingCoils = records(table(t, 'Equipment Summary_Entire Facility_Heating Coils')).map((r) => ({
    name: r.name,
    type: r.get('Type'),
    capacity: num(r.get('Nominal Total Capacity [W]')),
    efficiency: num(r.get('Nominal Efficiency [W/W]')),
  }));
  const coolingCoils = records(table(t, 'Equipment Summary_Entire Facility_Cooling Coils'))
    .filter((r) => r.name !== 'None')
    .map((r) => ({ name: r.name, type: r.get('Type'), capacity: num(r.get('Nominal Total Capacity [W]')), efficiency: num(r.get('Nominal Efficiency [W/W]')) }));
  const effOf = (coils: readonly { capacity: number; efficiency: number }[], what: string) =>
    coils.length === 0 ? null : weighted(coils.map((c) => ({ w: c.capacity, v: c.efficiency })), what);
  const fuelCoils = heatingCoils.filter((c) => c.type === 'Coil:Heating:Fuel' || c.type === 'Coil:Heating:Gas');
  const electricCoils = heatingCoils.filter((c) => c.type === 'Coil:Heating:Electric');
  const dxCoils = coolingCoils.filter((c) => c.type.startsWith('Coil:Cooling:DX'));
  if (dxCoils.length !== coolingCoils.length) notes.push('Some cooling coils are not DX; their efficiency is not read.');
  const plant = records(table(t, 'Equipment Summary_Entire Facility_Central Plant')).filter((r) => r.name !== 'None');
  if (plant.length > 0) notes.push(`Central plant present (${plant.map((p) => p.name).join(', ')}): not read by this check.`);
  const heaters = records(table(t, 'Equipment Summary_Entire Facility_Service Water Heating')).map((r) => ({
    capacity: num(r.get('Input [W]')),
    efficiency: num(r.get('Thermal Efficiency [W/W]')),
  }));

  const endUses = records(table(t, 'Annual Building Utility Performance Summary_Entire Facility_End Uses'));
  const use = (row: string, column: string) => must(num(endUses.find((r) => r.name === row)?.get(column)), `${row} ${column}`);

  // Sizing.
  const sizingParams = idfObjects(idf, 'Sizing:Parameters')[0];
  const zoneDesign = (name: string) =>
    records(table(t, `HVAC Sizing Summary_Entire Facility_${name}`))
      .filter((r) => counted.some((z) => z.name === r.name))
      .reduce((a, r) => a + must(num(r.get('User Design Load [W]')), `${name} ${r.name}`), 0);
  const days = records(table(t, 'Climatic Data Summary_Entire Facility_SizingPeriod:DesignDay'));
  const htgDay = days.find((d) => /HTG 99\.6%/.test(d.name));
  const clgDay = days.find((d) => /CLG \.4%/.test(d.name) || /CLG 0\.4%/.test(d.name));
  if (!htgDay || !clgDay) throw new Error('The output does not name a 99.6% heating and a 0.4% cooling design day');

  // Sizing:System's "Central Cooling Design Supply Air Temperature" (the ninth field).
  const supplyAir = idfObjects(idf, 'Sizing:System').map((f) => num(f[8]));

  return {
    prototype,
    city,
    zone,
    weatherFile: general.get('Weather File') ?? '',
    engine: general.get('Program Version and Build') ?? '',
    gfa,
    groundFloorArea,
    storeys,
    exposedPerimeter,
    wallGross,
    windowArea,
    skylightArea,
    uWall: weighted(walls.map((s) => ({ w: s.area, v: s.u })), 'wall U'),
    uRoof: weighted(roofs.map((s) => ({ w: s.area, v: s.u })), 'roof U'),
    uGround: weighted(floors.map((s) => ({ w: s.area, v: s.u })), 'ground U'),
    uWindow: weighted(windows.map((g) => ({ w: g.area, v: g.u })), 'window U'),
    shgc: weighted(windows.map((g) => ({ w: g.area, v: g.shgc })), 'SHGC'),
    wallReflectance: weighted(walls.map((s) => ({ w: s.area, v: s.reflectance })), 'wall reflectance'),
    roofReflectance: weighted(roofs.map((s) => ({ w: s.area, v: s.reflectance })), 'roof reflectance'),
    slabF,
    lighting: must(num(total.get('Lighting [W/m2]')), 'lighting'),
    plugProcess: must(num(total.get('Plug and Process [W/m2]')), 'plug and process'),
    areaPerPerson: must(num(total.get('People [m2 per person]')), 'people'),
    outdoorAirPerArea: voz / gfa,
    infiltrationAnnualM3: must(num(infiltration?.get('Infiltration [m3]')), 'infiltration'),
    heatRecoveryJ,
    efficiency: {
      fuelHeating: effOf(fuelCoils, 'fuel heating efficiency'),
      electricHeating: effOf(electricCoils, 'electric heating efficiency'),
      coolingCop: effOf(dxCoils, 'DX COP'),
      waterHeater: heaters.length ? weighted(heaters.map((h) => ({ w: h.capacity, v: h.efficiency })), 'water heater efficiency') : null,
      notes,
    },
    energy: {
      heatingElectric: use('Heating', 'Electricity [GJ]'),
      heatingGas: use('Heating', 'Natural Gas [GJ]'),
      coolingElectric: use('Cooling', 'Electricity [GJ]'),
      dhwElectric: use('Water Systems', 'Electricity [GJ]'),
      dhwGas: use('Water Systems', 'Natural Gas [GJ]'),
    },
    delivered: {
      heating: annualSum(t, 'CoilReportMonthly_', 'HEATING COIL HEATING ENERGY [J]'),
      coolingTotal: annualSum(t, 'CoilReportMonthly_', 'COOLING COIL TOTAL COOLING ENERGY [J]'),
      coolingSensible: annualSum(t, 'CoilReportMonthly_', 'COOLING COIL SENSIBLE COOLING ENERGY [J]'),
      dhw: Math.abs(annualSum(t, 'WaterHeaterReportMonthly_', 'WATER HEATER USE SIDE HEAT TRANSFER ENERGY [J]')),
    },
    sizing: {
      heatingCoilCapacity: heatingCoils.reduce((a, c) => a + must(c.capacity, `${c.name} capacity`), 0),
      coolingCoilCapacity: coolingCoils.reduce((a, c) => a + must(c.capacity, `${c.name} capacity`), 0),
      zoneHeatingDesign: zoneDesign('Zone Sensible Heating'),
      zoneCoolingDesign: zoneDesign('Zone Sensible Cooling'),
      heatingFactor: num(sizingParams?.[0]),
      coolingFactor: num(sizingParams?.[1]),
    },
    designDays: {
      heating: { name: htgDay.name, dryBulb: must(num(htgDay.get('Maximum Dry Bulb [C]')), 'heating design dry bulb') },
      cooling: {
        name: clgDay.name,
        dryBulb: must(num(clgDay.get('Maximum Dry Bulb [C]')), 'cooling design dry bulb'),
        range: must(num(clgDay.get('Daily Temperature Range [deltaC]')), 'cooling daily range'),
      },
    },
    supplyAirC: supplyAir.length && supplyAir.every((v) => v === supplyAir[0]) ? (supplyAir[0] ?? null) : null,
  };
}

// ---------------------------------------------------------------------------
// The prototype as this tool's input.

/** The tool's one constant infiltration flow, m³/s, for a 75 Pa leakage over the above-grade envelope. */
export const toolInfiltrationFlow = (leakage75: number, aboveGradeArea: number) => leakage75 * INFILTRATION_DESIGN_PRESSURE_FACTOR * aboveGradeArea;

export interface ToolCase {
  readonly input: BuildingInput;
  /** What was converted, and how, for the report. */
  readonly conversions: readonly string[];
}

/**
 * `defaults` is the tool's own type, resolved for the zone (schedules,
 * setpoints, HVAC hours, people's heat, DHW). `gains`:
 *  - 'published': lighting, plug and process, people density and outdoor air
 *    replaced by the prototype's published values;
 *  - 'tool': the tool's type defaults left as they are.
 * Geometry, envelope and infiltration are the prototype's in both.
 */
export function toolCase(f: PublishedFacts, defaults: TypeParams, gains: 'published' | 'tool'): ToolCase {
  const footprint = f.gfa / f.storeys;
  const wallTotal = ORIENTATIONS.reduce((a, o) => a + f.wallGross[o], 0);
  const wallEach = wallTotal / 4;
  // The tool splits the wall equally N/E/S/W; per-orientation WWR keeps each face's WINDOW area exact.
  const wwr = Object.fromEntries(ORIENTATIONS.map((o) => [o, f.windowArea[o] / wallEach])) as Record<Orientation, number>;
  const floorToFloor = wallTotal / (f.exposedPerimeter * f.storeys);
  const formFactor = (wallTotal + 2 * footprint) / f.gfa;
  const meanInfiltration = f.infiltrationAnnualM3 / (8760 * 3600);
  const leakage75 = meanInfiltration / (INFILTRATION_DESIGN_PRESSURE_FACTOR * (wallTotal + footprint));

  const mix: TypeParams =
    gains === 'published'
      ? {
          ...defaults,
          occupancy: { ...defaults.occupancy, areaPerPerson: f.areaPerPerson },
          lighting: { ...defaults.lighting, density: f.lighting },
          equipment: { ...defaults.equipment, density: f.plugProcess },
          ventilation: { perPerson: 0, perArea: f.outdoorAirPerArea, supplyPerArea: f.outdoorAirPerArea },
        }
      : defaults;

  const input: BuildingInput = {
    mix: [{ ...mix, share: 1 }],
    geometry: { gfa: f.gfa, storeys: f.storeys, floorToFloor, wwr, formFactor },
    envelope: {
      uWall: f.uWall,
      uWindow: f.uWindow,
      uRoof: f.uRoof,
      uGround: f.uGround,
      shgc: f.shgc,
      slabEdgeF: f.slabF,
      wallColour: TOOL_CHOICES.colour,
      roofColour: TOOL_CHOICES.colour,
      // The published layers: stucco, gypsum, insulation, gypsum (steel-framed) and built-up roofing over insulation on a metal deck.
      wallConstruction: 'steel-stud',
      roofConstruction: 'metal-deck',
    },
    leakage75,
    heatRecovery: 0,
    mass: TOOL_CHOICES.mass,
    carpet: TOOL_CHOICES.carpet,
    indoorRh: INDOOR_RH,
    dhwSupplyC: TOOL_CHOICES.dhwSupplyC,
    supplyAirC: SUPPLY_AIR_C,
  };

  const pct = (x: number) => `${(x * 100).toFixed(1)}%`;
  // Only to set beside the tool's grades, which are stated in cfm/ft² at 75 Pa: 1 cfm/ft² = 5.08 L/s·m².
  const cfm75 = (leakage75 * 1000) / 5.08;
  const conversions = [
    `Storeys ${f.storeys} = GFA ${f.gfa.toFixed(1)} m² ÷ slab ${f.groundFloorArea.toFixed(1)} m².`,
    `Floor-to-floor ${floorToFloor.toFixed(3)} m = gross wall ${wallTotal.toFixed(1)} m² ÷ (exposed perimeter ${f.exposedPerimeter.toFixed(2)} m × ${f.storeys}).`,
    `Form factor ${formFactor.toFixed(4)} = (wall ${wallTotal.toFixed(1)} + 2 × footprint ${footprint.toFixed(1)}) m² ÷ GFA; the roof is taken as the footprint${f.skylightArea > 0 ? `, skylights (${f.skylightArea.toFixed(1)} m²) included as roof` : ''}.`,
    `WWR per face ${ORIENTATIONS.map((o) => `${o} ${pct(wwr[o])}`).join(', ')}: each face's published window area over a quarter of the wall, since the tool splits the wall equally (published gross wall N/E/S/W ${ORIENTATIONS.map((o) => f.wallGross[o].toFixed(1)).join(' / ')} m²).`,
    `Leakage ${(leakage75 * 1000).toFixed(4)} L/s·m² at 75 Pa: the published annual infiltration ${(f.infiltrationAnnualM3 / 1e6).toFixed(3)} × 10⁶ m³ as a mean ${meanInfiltration.toFixed(4)} m³/s, over 0.112 × the above-grade envelope (${(wallTotal + footprint).toFixed(1)} m²). PNNL's is scheduled and wind-driven; the tool's is constant. That is ${cfm75.toFixed(3)} cfm/ft², set beside the tool's grades (leaky 1.8, typical 0.4, tight 0.08 cfm/ft², PNNL-18898 basis): the published mean is used, not a grade.`,
  ];
  return { input, conversions };
}

// ---------------------------------------------------------------------------
// PNNL's results as loads, and the comparison.

export interface Loads {
  /** kWh/m²·yr. */
  readonly heating: number;
  readonly cooling: number;
  readonly dhw: number;
}

export function pnnlDelivered(f: PublishedFacts): Loads {
  const per = (j: number) => j / J_PER_KWH / f.gfa;
  return { heating: per(f.delivered.heating), cooling: per(f.delivered.coolingTotal), dhw: per(f.delivered.dhw) };
}

/** Energy in × the published nominal efficiency. Null where energy is used but no efficiency is published. */
export function pnnlFuelTimesEfficiency(f: PublishedFacts): { heating: number | null; cooling: number | null; dhw: number | null } {
  const per = (gj: number) => (gj * J_PER_GJ) / J_PER_KWH / f.gfa;
  const e = f.efficiency;
  const part = (gj: number, eff: number | null) => (gj === 0 ? 0 : eff === null ? null : gj * eff);
  const sum = (...xs: (number | null)[]) => (xs.some((x) => x === null) ? null : per(xs.reduce<number>((a, x) => a + (x ?? 0), 0)));
  return {
    heating: sum(part(f.energy.heatingGas, e.fuelHeating), part(f.energy.heatingElectric, e.electricHeating)),
    cooling: sum(part(f.energy.coolingElectric, e.coolingCop)),
    // An electric water heater would be at its own published efficiency; the two here are gas.
    dhw: sum(part(f.energy.dhwGas, e.waterHeater), part(f.energy.dhwElectric, f.energy.dhwElectric === 0 ? 1 : null)),
  };
}

export interface ToolResult {
  /** kWh/m²·yr. */
  readonly annual: Loads;
  /** kWh/m²·yr, the sensible part of cooling. */
  readonly coolingSensible: number;
  /** W/m². */
  readonly designHeating: number;
  readonly designCooling: number | null;
  readonly coincidentHeating: number;
  readonly coincidentCooling: number;
  readonly designBasis: { readonly heating: string; readonly cooling: string };
  readonly warnings: readonly string[];
}

export function toolResult(m: Metrics, gfa: number, profileCoolingSensible: ArrayLike<number>, designBasis: ToolResult['designBasis'], warnings: readonly string[]): ToolResult {
  const kwh = (w: number) => w / 1000 / gfa;
  let sensible = 0;
  for (let i = 0; i < profileCoolingSensible.length; i++) sensible += profileCoolingSensible[i]!;
  return {
    annual: { heating: kwh(m.heating.annual), cooling: kwh(m.cooling.annual), dhw: kwh(m.dhw.annual) },
    coolingSensible: kwh(sensible),
    designHeating: (m.heating.designDay?.value ?? NaN) / gfa,
    designCooling: m.cooling.designDay ? m.cooling.designDay.value / gfa : null,
    coincidentHeating: m.heating.coincident.value / gfa,
    coincidentCooling: m.cooling.coincident.value / gfa,
    designBasis,
    warnings,
  };
}

export interface CaseResult {
  readonly prototype: Prototype;
  readonly label: string;
  readonly city: City;
  readonly zone: ClimateZone;
  readonly facts: PublishedFacts;
  readonly conversions: readonly string[];
  readonly pnnl: { readonly delivered: Loads; readonly fuel: ReturnType<typeof pnnlFuelTimesEfficiency>; readonly coolingSensible: number };
  readonly peaks: { readonly heatingCoils: number; readonly coolingCoils: number; readonly zoneHeating: number; readonly zoneCooling: number };
  /** The prototype's published gains, and the tool's own type defaults. */
  readonly tool: { readonly published: ToolResult; readonly defaults: ToolResult };
  readonly weather: { readonly label: string; readonly filled: number };
}

export function caseResult(
  f: PublishedFacts,
  conversions: readonly string[],
  tool: CaseResult['tool'],
  weather: Pick<WeatherYear, 'label' | 'filled'>,
): CaseResult {
  const filled = Object.values(weather.filled).reduce((a, n) => a + n, 0);
  return {
    prototype: f.prototype,
    label: PROTOTYPES[f.prototype].label,
    city: f.city,
    zone: f.zone,
    facts: f,
    conversions,
    pnnl: { delivered: pnnlDelivered(f), fuel: pnnlFuelTimesEfficiency(f), coolingSensible: f.delivered.coolingSensible / J_PER_KWH / f.gfa },
    peaks: {
      heatingCoils: f.sizing.heatingCoilCapacity / f.gfa,
      coolingCoils: f.sizing.coolingCoilCapacity / f.gfa,
      zoneHeating: f.sizing.zoneHeatingDesign / f.gfa,
      zoneCooling: f.sizing.zoneCoolingDesign / f.gfa,
    },
    tool,
    weather: { label: weather.label, filled },
  };
}

// ---------------------------------------------------------------------------
// The report.

const f1 = (x: number | null) => (x === null || !Number.isFinite(x) ? '—' : x.toFixed(1));
const ratio = (a: number | null, b: number | null) => (a === null || b === null || !(b > 0) ? '—' : (a / b).toFixed(2));
const gap = (a: number | null, b: number | null) => (a === null || b === null ? '—' : `${a - b >= 0 ? '+' : ''}${(a - b).toFixed(1)}`);

export const GAPS: readonly string[] = [
  'Schedules, setpoints and setbacks, HVAC hours: the tool\'s own type defaults (Heat Balance Studio\'s PNNL 90.1-2004 scorecard schedules; 21/24 °C occupied, 15.6/29.4 °C setback). The 90.1-2019 prototypes\' own schedules are in the IDF as Schedule:Compact and are not transcribed; PNNL\'s design-day thermostat at peak, 21/24 °C, matches the tool\'s occupied pair.',
  'People: the tool\'s Ch. 18 Table 1 row (owner, 17 Oct 2026) for heat per person; only the published DENSITY (m²/person) is taken. PNNL\'s activity schedule is not transcribed.',
  'Plug and process loads go wholly to the space in the tool. The office\'s include its elevators (published in Interior Equipment, all sensible to the zones in PNNL\'s Sensible Heat Gain Summary).',
  'Wall split: the tool splits the gross wall equally N/E/S/W (D16, form factor as the input). The window area on each face is kept exact through a per-face WWR; the opaque wall per face is not.',
  'Skylights (Stand-alone retail): the tool has no skylight; their area is counted as roof at the roof U, and the daylighting controls PNNL models are absent.',
  'Plenums (Medium office): PNNL models a return plenum per floor; the tool has none.',
  'Infiltration: PNNL\'s is scheduled (lower with the HVAC on) and wind-driven, plus door infiltration at the entrance; the tool takes one constant flow, set here to PNNL\'s published annual mean.',
  'Ground: PNNL uses the F-factor method against its own ground temperatures; the tool takes the published F-factor floors\' area-weighted U to its resolved ground temperature in the 8760, and the published F-factor on the heating design day.',
  'Surface colour: PNNL publishes solar reflectance 0.30 (absorptance 0.70) on walls and roof; the tool takes only "light" or "dark" and is left at its default, dark. No published value maps onto either class.',
  'Mass class: not published as an ISO 13790 class; the tool\'s default, medium. Wall and roof CTS take the steel-stud wall and metal-deck roof, the published layers\' nearest representative assemblies.',
  'HVAC system effects are in PNNL\'s delivered heat and not in the tool\'s ideal loads: VAV reheat after cooling to 12.8 °C (office), economizers, supply-fan heat in the airstream (counted by PNNL in the cooling coil load), DCV and part-load cycling. The tool reports building loads with outdoor air brought to 55 °F at the coil.',
  'DHW: the tool\'s annual hot water is an input, not a calculation. Since 17 Oct 2026 the commercial default IS PNNL\'s 90.1-2019 water heater use side (data/dhw/, owner\'s decision), so this row is circular: Stand-alone retail is 1.00 by construction, and the Medium office reads below 1 because the tool\'s office-large blends the Medium and Large Office prototypes floor-area-weighted.',
  'Peak loads: PNNL publishes autosized coil capacities and zone sensible design loads, not a whole-building design load. The coils carry PNNL\'s sizing factors (1.0 for the office, 1.2 for retail; Sizing:Parameters), shown divided out in their own column. The coil sums are non-coincident across zones and AHUs and include fan heat and VAV reheat sizing; the zone sums exclude outdoor air. Neither is the tool\'s design-day quantity; both are shown beside it.',
  'Design weather: heating takes the TMY3 EPW header\'s 99.6% dry bulb (2009 Handbook), the same value PNNL sized on. Cooling takes its dry bulb from the year\'s own monthly 0.4% (the tool reads monthly cooling days only from a DDY, and none is published with the prototypes), within about 1 K of PNNL\'s annual 0.4% day (both printed in each case). The cooling design day\'s clear-sky τb/τd are fitted to the year.',
];

export function reportMarkdown(r: { date: string; cases: readonly CaseResult[]; weatherFiles: Record<string, string> }): string {
  const L: string[] = [];
  L.push('# PNNL prototype check');
  L.push('');
  L.push(`Generated ${r.date} by \`npm run validate:pnnl\`. A back-end check: not part of the app, the Worker or \`npm test\`. **The gap is recorded, not tuned to** (PLAN §5 validation; owner, 17 Oct 2026: published PNNL results, option (b), no EnergyPlus run here).`);
  L.push('');
  L.push(`Edition: ANSI/ASHRAE/IES Standard ${EDITION} prototypes (PNNL, ${r.cases[0]?.facts.engine.split(',').slice(0, 2).join(',') ?? 'EnergyPlus'}). Retrieved ${RETRIEVED}.`);
  L.push('');
  L.push('## Sources');
  L.push('');
  L.push(`- ${SOURCES.page.title}. <${SOURCES.page.url}>`);
  for (const p of [...new Set(r.cases.map((c) => c.prototype))]) L.push(`- ASHRAE901_${p}_STD2019.zip — the .idf inputs and .table.htm outputs for every climate city. <${packageUrl(p)}>`);
  L.push(`- ${SOURCES.weather.title}. <${SOURCES.weather.url}>`);
  for (const [city, file] of Object.entries(r.weatherFiles)) L.push(`  - ${city}: \`${file}\``);
  L.push(`- ${SOURCES.scorecards.title}. <${SOURCES.scorecards.url}>`);
  L.push('');
  L.push('Every PNNL number below is read from those files by `scripts/validate/pnnl-lib.ts`; the table each came from is named where it is used.');
  L.push('');

  L.push('## Annual loads, kWh/m²·yr');
  L.push('');
  L.push('PNNL **delivered** = heat moved by every heating coil, total (sensible + latent) by every cooling coil (CoilReportMonthly), and the water heater\'s use side (WaterHeaterReportMonthly). PNNL **fuel × eff** = end-use energy (Annual Building Utility Performance Summary) × the nominal efficiency in PNNL\'s Equipment Summary (below). **Tool** = this tool\'s 8760 on the same TMY3 year with the prototype\'s geometry, envelope, infiltration and published gains; **tool (type defaults)** keeps the prototype\'s geometry and envelope but the tool\'s own gains and outdoor air for the type. Ratio = tool ÷ PNNL delivered; gap = tool − PNNL delivered.');
  L.push('');
  L.push('| Case | End use | PNNL delivered | PNNL fuel × eff | Tool | Ratio | Gap | Ratio to fuel × eff | Tool (type defaults) | Ratio |');
  L.push('|---|---|--:|--:|--:|--:|--:|--:|--:|--:|');
  for (const c of r.cases) {
    const name = `${c.label}, ${c.city} (${c.zone})`;
    const rows: [string, number, number | null, number, number][] = [
      ['Heating', c.pnnl.delivered.heating, c.pnnl.fuel.heating, c.tool.published.annual.heating, c.tool.defaults.annual.heating],
      ['Cooling', c.pnnl.delivered.cooling, c.pnnl.fuel.cooling, c.tool.published.annual.cooling, c.tool.defaults.annual.cooling],
      ['DHW', c.pnnl.delivered.dhw, c.pnnl.fuel.dhw, c.tool.published.annual.dhw, c.tool.defaults.annual.dhw],
    ];
    for (const [use, d, fuel, t, td] of rows) {
      L.push(`| ${name} | ${use} | ${f1(d)} | ${f1(fuel)} | ${f1(t)} | ${ratio(t, d)} | ${gap(t, d)} | ${ratio(t, fuel)} | ${f1(td)} | ${ratio(td, d)} |`);
    }
  }
  L.push('');
  L.push('Cooling\'s sensible part, kWh/m²·yr (PNNL: coil sensible; tool: 8760 sensible):');
  L.push('');
  L.push('| Case | PNNL | Tool | Ratio |');
  L.push('|---|--:|--:|--:|');
  for (const c of r.cases) L.push(`| ${c.label}, ${c.city} | ${f1(c.pnnl.coolingSensible)} | ${f1(c.tool.published.coolingSensible)} | ${ratio(c.tool.published.coolingSensible, c.pnnl.coolingSensible)} |`);
  L.push('');

  L.push('## Peak loads, W/m²');
  L.push('');
  L.push('PNNL: the sum of autosized heating / cooling coil capacities (Equipment Summary, Nominal Total Capacity), as printed and with PNNL\'s sizing factor divided out, and the sum of zone sensible design loads (HVAC Sizing Summary, User Design Load). Tool: the design-day headline (ASHRAE heating steady state at 99.6%; RTS cooling, sensible + latent) and the 8760\'s coincident peak.');
  L.push('');
  L.push('| Case | Side | PNNL coils | PNNL coils ÷ sizing factor | PNNL zones (sensible) | Tool design day | Ratio to coils ÷ factor | Tool coincident (8760) |');
  L.push('|---|---|--:|--:|--:|--:|--:|--:|');
  for (const c of r.cases) {
    const name = `${c.label}, ${c.city}`;
    L.push(`| ${name} | Heating | ${f1(c.peaks.heatingCoils)} | ${f1(c.peaks.heatingCoils / c.facts.sizing.heatingFactor)} | ${f1(c.peaks.zoneHeating)} | ${f1(c.tool.published.designHeating)} | ${ratio(c.tool.published.designHeating, c.peaks.heatingCoils / c.facts.sizing.heatingFactor)} | ${f1(c.tool.published.coincidentHeating)} |`);
    L.push(`| ${name} | Cooling | ${f1(c.peaks.coolingCoils)} | ${f1(c.peaks.coolingCoils / c.facts.sizing.coolingFactor)} | ${f1(c.peaks.zoneCooling)} | ${f1(c.tool.published.designCooling)} | ${ratio(c.tool.published.designCooling, c.peaks.coolingCoils / c.facts.sizing.coolingFactor)} | ${f1(c.tool.published.coincidentCooling)} |`);
  }
  L.push('');

  L.push('## Efficiencies used for fuel × eff (from PNNL\'s own Equipment Summary)');
  L.push('');
  L.push('| Case | Fuel heating coil | Electric heating coil | DX cooling, gross rated COP | Water heater thermal efficiency |');
  L.push('|---|--:|--:|--:|--:|');
  const e2 = (x: number | null) => (x === null ? 'none' : x.toFixed(2));
  for (const c of r.cases) {
    const e = c.facts.efficiency;
    L.push(`| ${c.label}, ${c.city} | ${e2(e.fuelHeating)} | ${e2(e.electricHeating)} | ${e2(e.coolingCop)} | ${e2(e.waterHeater)} |`);
  }
  L.push('');
  L.push('Capacity-weighted where a building has several. The DX COP is the coil\'s gross rated COP (EnergyPlus "Nominal Efficiency"); EnergyPlus corrects it hour by hour for temperature and part load, so the annual coil output over its electricity runs above it, and fuel × eff reads low for cooling. The water heaters\' published energy factors are 0.18–0.19 (standby-dominated), so gas × thermal efficiency reads high for DHW. That is why the delivered column is the one the ratio is taken against.');
  for (const c of r.cases) for (const n of c.facts.efficiency.notes) L.push(`- ${c.label}, ${c.city}: ${n}`);
  L.push('');

  L.push('## Each case');
  for (const c of r.cases) {
    const f = c.facts;
    L.push('');
    L.push(`### ${c.label}, ${c.city} (${c.zone})`);
    L.push('');
    L.push(`- Output: \`ASHRAE901_${c.prototype}_STD2019_${c.city}.table.htm\`; weather ${f.weatherFile}; the tool read it as ${c.weather.label}${c.weather.filled ? `, ${c.weather.filled} values filled` : ', no values filled'}.`);
    L.push(`- PNNL sized on ${f.designDays.heating.name} (${f.designDays.heating.dryBulb} °C) and ${f.designDays.cooling.name} (${f.designDays.cooling.dryBulb} °C, range ${f.designDays.cooling.range} K); sizing factors ${f.sizing.heatingFactor} / ${f.sizing.coolingFactor}${f.supplyAirC !== null ? `; system supply air ${f.supplyAirC} °C` : ''}. The tool\'s design day: heating ${c.tool.published.designBasis.heating}; cooling ${c.tool.published.designBasis.cooling}.`);
    L.push(`- Published: GFA ${f.gfa.toFixed(1)} m², ${f.storeys} storey${f.storeys > 1 ? 's' : ''}; U wall ${f.uWall.toFixed(3)}, roof ${f.uRoof.toFixed(3)}, ground ${f.uGround.toFixed(3)}, window ${f.uWindow.toFixed(3)} W/m²K (with films, area-weighted, Envelope Summary); SHGC ${f.shgc.toFixed(3)}; slab F ${f.slabF.toFixed(4)} W/m·K; lighting ${f.lighting.toFixed(2)} W/m², plug and process ${f.plugProcess.toFixed(2)} W/m², ${f.areaPerPerson.toFixed(2)} m²/person (Zone Summary); design outdoor air ${(f.outdoorAirPerArea * 1000).toFixed(3)} L/s·m² (DesignSpecification:OutdoorAir); air-side heat recovery ${f.heatRecoveryJ === 0 ? 'none' : `${(f.heatRecoveryJ / 1e9).toFixed(1)} GJ`}.`);
    L.push(`- PNNL energy in, GJ: heating ${f.energy.heatingGas.toFixed(1)} gas + ${f.energy.heatingElectric.toFixed(1)} electric; cooling ${f.energy.coolingElectric.toFixed(1)} electric; water systems ${f.energy.dhwGas.toFixed(1)} gas + ${f.energy.dhwElectric.toFixed(1)} electric.`);
    L.push('- Converted for the tool:');
    for (const x of c.conversions) L.push(`  - ${x}`);
    for (const w of c.tool.published.warnings) L.push(`- Tool warning: ${w}`);
  }
  L.push('');
  L.push('## What could not be matched, or is not published in a form the tool takes');
  L.push('');
  for (const g of GAPS) L.push(`- ${g}`);
  L.push('');
  L.push('## Not used');
  L.push('');
  L.push('- Primary school: its published plug and process density (51.7 W/m² in Buffalo) is dominated by the kitchen, which this tool excludes from the school type (no exhaust model). Comparing it would compare the kitchen.');
  L.push('- The prototypes\' hourly results: PNNL publishes the tabular (annual, monthly, sizing) output only, so hourly shape is not checked.');
  L.push('');
  return `${L.join('\n')}\n`;
}
