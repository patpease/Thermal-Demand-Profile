/**
 * What the input rail holds, and how it becomes a `BuildingInput` (phase 06).
 *
 * A `Project` is canonical SI with every value the user has not given held
 * as null. `resolveProject` fills what has a source — the type's cited gains,
 * the stock's DHW, the archetype's control, the square plan — and lists the
 * rest. A value is either sourced, the user's, or MISSING (rule 8): never a
 * plausible number. Blocking gaps (floor area, U-values …) hold the run;
 * non-blocking ones enter as 0 and are shown missing, as `typeDefaults`
 * does (latent per person was one until Ch. 18 Table 1 sourced it, 17 Oct).
 *
 * Every field's source is reported under a stable key so the rail can put a
 * chip beside it, and an edited value drops its chip: a typed-over default is
 * no longer the standard's number (Heat Balance Studio's editGains rule).
 *
 * No React: the share link (phase 08) and the API (08b) resolve the same way.
 */
import type { RoofConstructionId, WallConstructionId } from './constructions.ts';
import { ARCHETYPE_SOURCE } from './buildingTypes.ts';
import { COUNTY_SOURCE } from './countyZone.ts';
import { CONSTRUCTION_BY_MASS, designOutdoorAir, HEAT_RECOVERY, SUPPLY_AIR_SOURCE, LEAKAGE_GRADES, leakage75, typeDefaults } from './defaults.ts';
import type { BuildingInput, BuildingTypeId, MassClass, SurfaceColour, TypeParams } from './types.ts';
import type { ClimateZone } from './zones.ts';

export type LeakageGrade = keyof typeof LEAKAGE_GRADES;
export type HeatRecoveryKind = keyof typeof HEAT_RECOVERY;

/** Per-type values the user typed over a default. Canonical SI. */
export interface TypeOverrides {
  readonly areaPerPerson?: number;
  readonly sensiblePerPerson?: number;
  readonly latentPerPerson?: number;
  readonly lighting?: number;
  readonly equipment?: number;
  readonly dhwKWhPerM2?: number;
  readonly heatOccupied?: number;
  readonly coolOccupied?: number;
  readonly heatSetback?: number;
  readonly coolSetback?: number;
  /** Supply air, m³/s per m² (R12). Left out: the outdoor air, recomputed from this type's people. */
  readonly supplyAir?: number;
}
export type OverrideKey = keyof TypeOverrides;

export interface MixEntry {
  readonly id: BuildingTypeId;
  /** % of gross floor area, 0–100. */
  readonly pct: number;
  readonly overrides: TypeOverrides;
}

export interface Project {
  /**
   * Field keys still holding the example's value, so their chips say so.
   * Editing a field takes its key out: the badge never outlives the number.
   */
  readonly example: readonly string[];
  readonly zone: ClimateZone | null;
  /**
   * Where the zone came from: the county's published zone, the weather's
   * degree days, the user, or the example. The county wins over degree days.
   */
  readonly zoneBasis: 'county' | 'derived' | 'chosen' | 'example' | null;
  /** "Suffolk County, Massachusetts" when the zone is the county's. */
  readonly zoneCounty: string | null;
  readonly mix: readonly MixEntry[];
  readonly geometry: {
    readonly gfa: number | null;
    readonly storeys: number | null;
    readonly floorToFloor: number | null;
    readonly wwr: number | null;
    /** Null: the square plan's. */
    readonly formFactor: number | null;
  };
  readonly envelope: {
    readonly uWall: number | null;
    readonly uWindow: number | null;
    readonly uRoof: number | null;
    readonly uGround: number | null;
    readonly shgc: number | null;
    readonly slabEdgeF: number | null;
    readonly wallColour: SurfaceColour;
    readonly roofColour: SurfaceColour;
    /** Null: by mass class (CONSTRUCTION_BY_MASS). */
    readonly wallConstruction: WallConstructionId | null;
    readonly roofConstruction: RoofConstructionId | null;
  };
  readonly airtightness: LeakageGrade;
  readonly heatRecovery: HeatRecoveryKind;
  readonly mass: MassClass;
  /** °C. Null: the tool's 60 °C. */
  readonly dhwSupplyC: number | null;
}

/** Where the building is. */
export interface Place {
  readonly label: string;
  readonly latitude: number;
  readonly longitude: number;
  /** How it was found: the search, typed coordinates, a weather file, the sample. */
  readonly kind: 'geocoded' | 'coordinates' | 'file' | 'sample';
  /** A US match's state and county, for the published zone. */
  readonly county: { readonly state: string; readonly name: string } | null;
}

export type WeatherMode = 'current' | 'actual' | 'file' | 'sample';

/** "Boston, Massachusetts, United States" → "Boston, Massachusetts": how a place is named on exports and in the CSV. */
export const shortSite = (label: string) => label.split(',').slice(0, 2).join(',').trim();

export const MAX_TYPES = 5;

/**
 * Default assumptions where no published value sets one (owner, 16 Oct
 * 2026: good assumptions, chipped "default"). Each is listed on BACKLOG.
 */
export const TOOL_CHOICES = {
  mass: 'medium' as MassClass,
  airtightness: 'typical' as LeakageGrade,
  heatRecovery: 'none' as HeatRecoveryKind,
  /** Shapes the daily mains scaling only; the annual DHW is the stock's. */
  dhwSupplyC: 60,
  colour: 'dark' as SurfaceColour,
  /** Owner, 17 Oct 2026: carpet for commercial floors; the cooling design day's RTF column. */
  carpet: true,
} as const;

/** PLAN §5: 50% RH held indoors in cooling. */
export const INDOOR_RH = 50;
/** Owner, 15 October 2026: outdoor air delivered at 55 °F. */
export const SUPPLY_AIR_C = ((55 - 32) * 5) / 9;

export function emptyProject(id: BuildingTypeId = 'office-large'): Project {
  return {
    example: [],
    zone: null,
    zoneBasis: null,
    zoneCounty: null,
    mix: [{ id, pct: 100, overrides: {} }],
    geometry: {
      gfa: null,
      storeys: null,
      floorToFloor: null,
      wwr: null,
      formFactor: null,
    },
    envelope: {
      uWall: null,
      uWindow: null,
      uRoof: null,
      uGround: null,
      shgc: null,
      slabEdgeF: null,
      wallColour: TOOL_CHOICES.colour,
      roofColour: TOOL_CHOICES.colour,
      wallConstruction: null,
      roofConstruction: null,
    },
    airtightness: TOOL_CHOICES.airtightness,
    heatRecovery: TOOL_CHOICES.heatRecovery,
    mass: TOOL_CHOICES.mass,
    dhwSupplyC: null,
  };
}

export const EXAMPLE_KEYS: readonly string[] = [
  'mix.0.latentPerPerson',
  'geometry.gfa',
  'geometry.storeys',
  'geometry.floorToFloor',
  'geometry.wwr',
  'geometry.formFactor',
  'envelope.uWall',
  'envelope.uWindow',
  'envelope.uRoof',
  'envelope.uGround',
  'envelope.shgc',
  'envelope.wallColour',
  'envelope.roofColour',
  'envelope.wallConstruction',
  'envelope.roofConstruction',
  'airtightness',
  'heatRecovery',
  'mass',
  'dhwSupplyC',
];

/** A project with one field changed by the user: that field is no longer the example's. */
export function edited(project: Project, key: string): Project['example'] {
  return project.example.filter((k) => k !== key);
}

/**
 * The example: the mockup's Boston office, as tests/helpers/fixtures.ts
 * states it. ILLUSTRATIVE values, not defaults — every chip says "example".
 * tests/project.test.ts holds it equal to the fixture.
 */
export const EXAMPLE_PROJECT: Project = {
  ...emptyProject('office-large'),
  example: EXAMPLE_KEYS,
  zone: '5A',
  // Boston's own: Suffolk County is 5A (PNNL-33270), so the example's zone is cited.
  zoneBasis: 'county',
  zoneCounty: 'Suffolk County, Massachusetts',
  mix: [{ id: 'office-large', pct: 100, overrides: { latentPerPerson: 55 } }],
  geometry: {
    // Authored in ft², the default display (R7): 23,226 m² read as 250,003 ft².
    gfa: 23_225.76, // 250,000 ft² exactly (1 ft² = 0.09290304 m²)
    storeys: 12,
    floorToFloor: 3.96,
    wwr: 0.4,
    formFactor: 0.62,
  },
  envelope: {
    uWall: 0.36,
    uWindow: 2.0,
    uRoof: 0.18,
    uGround: 0.5,
    shgc: 0.38,
    slabEdgeF: null,
    wallColour: 'dark',
    roofColour: 'dark',
    wallConstruction: 'precast-concrete',
    roofConstruction: 'metal-deck',
  },
  dhwSupplyC: 60,
};

export type SourceKind = 'cited' | 'archetype' | 'derived' | 'tool' | 'example' | 'user' | 'missing';

export interface FieldSource {
  readonly kind: SourceKind;
  /** The full citation or reason, for the chip's title. */
  readonly text: string;
}

export interface Resolution {
  /** Null while a blocking value is missing or the mix does not add up. */
  readonly input: BuildingInput | null;
  /** Field key → where its value came from. */
  readonly sources: Readonly<Record<string, FieldSource>>;
  /** Keys with no value. */
  readonly missing: readonly string[];
  /** The subset of `missing` that holds the run. */
  readonly blocking: readonly string[];
  /** Why the mix cannot run, if it cannot. */
  readonly mixProblem: 'sum' | 'duplicate' | 'count' | null;
  /** The square plan's form factor, when GFA, storeys and height are known. */
  readonly squarePlan: number | null;
}

/** The square plan's form factor (geometry.ts's, restated to keep model/ free of engine/). */
export function squarePlan(gfa: number, storeys: number, floorToFloor: number): number {
  const footprint = gfa / storeys;
  return (2 * footprint + 4 * Math.sqrt(footprint) * storeys * floorToFloor) / gfa;
}

const OVERRIDE_PATH: Record<OverrideKey, string> = {
  areaPerPerson: 'occupancy.areaPerPerson',
  sensiblePerPerson: 'occupancy.sensiblePerPerson',
  latentPerPerson: 'occupancy.latentPerPerson',
  lighting: 'lighting.density',
  equipment: 'equipment.density',
  dhwKWhPerM2: 'dhw.annualKWhPerM2',
  heatOccupied: 'control',
  coolOccupied: 'control',
  heatSetback: 'control',
  coolSetback: 'control',
  supplyAir: 'ventilation.supplyPerArea',
};

/** An archetype field whose value the owner has since set (R9's setpoints) is a default assumption, chipped "default". */
const kindOf = (path: string, text: string): SourceKind =>
  path === 'ventilation.supplyPerArea'
    ? text === SUPPLY_AIR_SOURCE
      ? 'derived'
      : 'tool'
    : path === 'control' || path === 'weekend' || path === 'dhw.profile'
      ? text === ARCHETYPE_SOURCE
        ? 'archetype'
        : 'tool'
      : 'cited';

/** The type's resolved parameters with the user's overrides applied, and each field's source. */
export function resolveType(entry: MixEntry, zone: ClimateZone, isExample: (k: OverrideKey) => boolean = () => false) {
  const d = typeDefaults(entry.id, zone, entry.pct / 100);
  const o = entry.overrides;
  const p = d.params;
  let params: TypeParams = {
    ...p,
    occupancy: {
      ...p.occupancy,
      areaPerPerson: o.areaPerPerson ?? p.occupancy.areaPerPerson,
      sensiblePerPerson: o.sensiblePerPerson ?? p.occupancy.sensiblePerPerson,
      latentPerPerson: o.latentPerPerson ?? p.occupancy.latentPerPerson,
    },
    lighting: { ...p.lighting, density: o.lighting ?? p.lighting.density },
    equipment: { ...p.equipment, density: o.equipment ?? p.equipment.density },
    control: {
      ...p.control,
      heatOccupied: o.heatOccupied ?? p.control.heatOccupied,
      coolOccupied: o.coolOccupied ?? p.control.coolOccupied,
      heatSetback: o.heatSetback ?? p.control.heatSetback,
      coolSetback: o.coolSetback ?? p.control.coolSetback,
    },
    dhw: { ...p.dhw, annualKWhPerM2: o.dhwKWhPerM2 ?? p.dhw.annualKWhPerM2 },
  };
  // Not given, the supply is the outdoor air of THESE people (an edited
  // area per person moves it), as the tool has always supplied (R12).
  const derived = d.sources['ventilation.supplyPerArea'] === SUPPLY_AIR_SOURCE;
  params = { ...params, ventilation: { ...params.ventilation, supplyPerArea: o.supplyAir ?? (derived ? designOutdoorAir(params) : p.ventilation.supplyPerArea) } };
  const sources: Record<OverrideKey, FieldSource> = {} as Record<OverrideKey, FieldSource>;
  const missing: OverrideKey[] = [];
  for (const k of Object.keys(OVERRIDE_PATH) as OverrideKey[]) {
    const path = OVERRIDE_PATH[k];
    if (o[k] !== undefined) sources[k] = isExample(k) ? { kind: 'example', text: EXAMPLE_TEXT } : { kind: 'user', text: USER_TEXT };
    else if (d.missing.includes(path)) {
      sources[k] = { kind: 'missing', text: MISSING_TEXT };
      missing.push(k);
    } else sources[k] = { kind: kindOf(path, d.sources[path] ?? ''), text: d.sources[path] ?? '' };
  }
  return { params, sources, missing };
}

export const EXAMPLE_TEXT = 'The example building’s value: illustrative, not a default.';
export const USER_TEXT = 'Entered by you.';
export const MISSING_TEXT = 'No published source is in the tool yet. Enter a value.';
const TOOL_TEXT = 'Default assumption: no published value sets it. Change it to suit the building.';

export function resolveProject(project: Project): Resolution {
  const sources: Record<string, FieldSource> = {};
  const missing: string[] = [];
  const blocking: string[] = [];
  const ex = new Set(project.example);
  const given = (key: string, v: number | null, block = true): number => {
    if (v === null) {
      sources[key] = { kind: 'missing', text: MISSING_TEXT };
      missing.push(key);
      if (block) blocking.push(key);
      return 0;
    }
    sources[key] = ex.has(key) ? { kind: 'example', text: EXAMPLE_TEXT } : { kind: 'user', text: USER_TEXT };
    return v;
  };
  const choice = (key: string, isDefault: boolean, text = TOOL_TEXT) => {
    sources[key] = ex.has(key) ? { kind: 'example', text: EXAMPLE_TEXT } : isDefault ? { kind: 'tool', text } : { kind: 'user', text: USER_TEXT };
  };

  // Zone: the DHW default and the stock check need it.
  if (project.zone === null) {
    sources['zone'] = { kind: 'missing', text: MISSING_TEXT };
    missing.push('zone');
    blocking.push('zone');
  } else {
    sources['zone'] =
      project.zoneBasis === 'county'
        ? { kind: 'cited', text: `${COUNTY_SOURCE}: ${project.zoneCounty ?? ''}.` }
        : project.zoneBasis === 'derived'
        ? {
            kind: 'derived',
            text: 'From the weather year’s degree days by ASHRAE 169’s thermal criteria, where the county is not known; the moisture letter is assumed. Check it.',
          }
        : project.zoneBasis === 'example'
          ? { kind: 'example', text: EXAMPLE_TEXT }
          : { kind: 'user', text: USER_TEXT };
  }

  // Mix.
  const pctSum = project.mix.reduce((a, m) => a + m.pct, 0);
  const ids = new Set(project.mix.map((m) => m.id));
  const mixProblem =
    project.mix.length < 1 || project.mix.length > MAX_TYPES
      ? 'count'
      : ids.size !== project.mix.length
        ? 'duplicate'
        : Math.abs(pctSum - 100) > 1e-6 || project.mix.some((m) => !(m.pct > 0))
          ? 'sum'
          : null;
  const mix: TypeParams[] = [];
  if (project.zone) {
    project.mix.forEach((m, i) => {
      const r = resolveType(m, project.zone!, (k) => ex.has(`mix.${i}.${k}`));
      mix.push(r.params);
      for (const [k, s] of Object.entries(r.sources)) sources[`mix.${i}.${k}`] = s;
      for (const k of r.missing) missing.push(`mix.${i}.${k}`);
    });
  }

  // Geometry.
  const g = project.geometry;
  const gfa = given('geometry.gfa', g.gfa);
  const storeys = given('geometry.storeys', g.storeys);
  const floorToFloor = given('geometry.floorToFloor', g.floorToFloor);
  const wwr = given('geometry.wwr', g.wwr);
  const plan = g.gfa && g.storeys && g.floorToFloor ? squarePlan(g.gfa, g.storeys, g.floorToFloor) : null;
  let formFactor = 0;
  if (g.formFactor !== null) formFactor = given('geometry.formFactor', g.formFactor);
  else if (plan !== null) {
    formFactor = plan;
    sources['geometry.formFactor'] = {
      kind: 'derived',
      text: 'A square plan at this floor area, storey count and height (PLAN §4).',
    };
  } else {
    sources['geometry.formFactor'] = {
      kind: 'derived',
      text: 'A square plan, once floor area, storeys and height are given.',
    };
    blocking.push('geometry.formFactor');
  }

  // Envelope: no cited default by vintage yet (BACKLOG) — every U and the SHGC is the user's.
  const e = project.envelope;
  const uWall = given('envelope.uWall', e.uWall);
  const uWindow = given('envelope.uWindow', e.uWindow);
  const uRoof = given('envelope.uRoof', e.uRoof);
  const uGround = given('envelope.uGround', e.uGround);
  const shgc = given('envelope.shgc', e.shgc);
  sources['envelope.slabEdgeF'] =
    e.slabEdgeF === null
      ? {
          kind: 'derived',
          text: 'Not given: the heating design day takes the slab as U·A to the ground temperature, and says so.',
        }
      : { kind: 'user', text: USER_TEXT };
  choice('envelope.wallColour', e.wallColour === TOOL_CHOICES.colour);
  choice('envelope.roofColour', e.roofColour === TOOL_CHOICES.colour);
  const byMass = CONSTRUCTION_BY_MASS[project.mass];
  const byMassText = 'Default assumption by mass class: the representative assembly whose generated CTS the cooling design day uses.';
  choice('envelope.wallConstruction', e.wallConstruction === null, byMassText);
  choice('envelope.roofConstruction', e.roofConstruction === null, byMassText);

  // Air, mass, DHW supply.
  choice(
    'airtightness',
    project.airtightness === TOOL_CHOICES.airtightness,
    `Default assumption for the grade; the grade’s rate is ${LEAKAGE_GRADES[project.airtightness].source} (PNNL-18898).`,
  );
  choice(
    'heatRecovery',
    project.heatRecovery === TOOL_CHOICES.heatRecovery,
    'Default assumption: no recovery unless one is named. Device effectiveness: IBPSA-USA BEMP table, mid-range.',
  );
  choice('mass', project.mass === TOOL_CHOICES.mass);
  choice('carpet', true, 'Default assumption: carpeted floors, which picks the cooling design day’s radiant time factors (ASHRAE Ch. 18 Tables 19 and 20).');
  choice('dhwSupplyC', project.dhwSupplyC === null, 'Default assumption. It shapes the day-to-day mains scaling only; the annual hot water is the stock’s.');

  const input: BuildingInput | null =
    blocking.length > 0 || mixProblem !== null || !project.zone
      ? null
      : {
          mix,
          geometry: { gfa, storeys, floorToFloor, wwr, formFactor },
          envelope: {
            uWall,
            uWindow,
            uRoof,
            uGround,
            shgc,
            slabEdgeF: e.slabEdgeF,
            wallColour: e.wallColour,
            roofColour: e.roofColour,
            wallConstruction: e.wallConstruction ?? byMass.wall,
            roofConstruction: e.roofConstruction ?? byMass.roof,
          },
          leakage75: leakage75(project.airtightness),
          heatRecovery: HEAT_RECOVERY[project.heatRecovery],
          mass: project.mass,
          carpet: TOOL_CHOICES.carpet,
          indoorRh: INDOOR_RH,
          dhwSupplyC: project.dhwSupplyC ?? TOOL_CHOICES.dhwSupplyC,
          supplyAirC: SUPPLY_AIR_C,
        };
  return { input, sources, missing, blocking, mixProblem, squarePlan: plan };
}

/** Field keys in one rail group, for its "n defaults · n missing" line. */
export function groupKeys(group: 'location' | 'building' | 'geometry' | 'envelope' | 'gains', project: Project): string[] {
  const types = project.mix.flatMap((_, i) => (Object.keys(OVERRIDE_PATH) as OverrideKey[]).map((k) => `mix.${i}.${k}`));
  switch (group) {
    case 'location':
      return ['zone'];
    case 'building':
      return [];
    case 'geometry':
      return ['geometry.gfa', 'geometry.storeys', 'geometry.floorToFloor', 'geometry.wwr', 'geometry.formFactor'];
    case 'envelope':
      return [
        'envelope.uWall',
        'envelope.uWindow',
        'envelope.uRoof',
        'envelope.uGround',
        'envelope.shgc',
        'envelope.slabEdgeF',
        'envelope.wallColour',
        'envelope.roofColour',
        'envelope.wallConstruction',
        'envelope.roofConstruction',
        'airtightness',
        'heatRecovery',
        'mass',
      ];
    case 'gains':
      return [...types, 'dhwSupplyC'];
  }
}
