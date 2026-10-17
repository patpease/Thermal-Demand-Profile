/**
 * `POST /api/v1/profiles` → one `Project` per run (phase 08b, PLAN §8).
 *
 * The body is the plan's: `{ units, weather, runs: [...] }`, 1–10 runs. A run
 * that cannot be read is skipped and reported (PLAN: "the batch still
 * returns"); a request that cannot be read at all is one error. Every number
 * is converted from the request's units to SI here and nowhere else, and
 * resolved by the page's own `resolveProject` — so what the API runs is what
 * the page would run for the same values.
 */
import { BUILDING_TYPES } from '../model/buildingTypes.ts';
import { ROOF_ASSEMBLIES, WALL_ASSEMBLIES } from '../model/constructions.ts';
import { HEAT_RECOVERY, LEAKAGE_GRADES } from '../model/defaults.ts';
import { emptyProject, MAX_TYPES } from '../model/project.ts';
import type { MixEntry, OverrideKey, Project, TypeOverrides } from '../model/project.ts';
import type { BuildingTypeId, MassClass, SurfaceColour } from '../model/types.ts';
import { fromDisplay } from '../model/units.ts';
import type { UnitSystem } from '../model/units.ts';
import { ZONES } from '../model/zones.ts';
import type { ClimateZone } from '../model/zones.ts';
import { DHW_SUPPLY_FIELD, ENVELOPE_FIELDS, GAIN_FIELDS, GEOMETRY_FIELDS, MAX_RUNS } from './fields.ts';
import type { NumberField } from './fields.ts';

export type WeatherSpec = { readonly kind: 'current' } | { readonly kind: 'year'; readonly year: number } | { readonly kind: 'epw' };

export interface ParsedRun {
  readonly id: string;
  readonly project: Project;
  /** The place as the request names it, and/or its coordinates. */
  readonly site: { readonly name: string | null; readonly latitude: number | null; readonly longitude: number | null };
  readonly weather: WeatherSpec;
}

export interface RunError {
  readonly id: string;
  readonly message: string;
}

export interface ParsedRequest {
  readonly units: UnitSystem;
  readonly runs: readonly ParsedRun[];
  readonly errors: readonly RunError[];
}

export class RequestError extends Error {}

const MASSES: readonly MassClass[] = ['very-light', 'light', 'medium', 'heavy', 'very-heavy'];
const COLOURS: readonly SurfaceColour[] = ['light', 'dark'];

class Bad extends Error {}

function record(v: unknown, what: string): Record<string, unknown> {
  if (!v || typeof v !== 'object' || Array.isArray(v)) throw new Bad(`${what} must be an object.`);
  return v as Record<string, unknown>;
}

function number(raw: Record<string, unknown>, f: NumberField, units: UnitSystem): number | null {
  const v = raw[f.name];
  if (v === undefined || v === null) return null;
  if (typeof v !== 'number' || !Number.isFinite(v)) throw new Bad(`${f.name} must be a number.`);
  if (f.integer && !Number.isInteger(v)) throw new Bad(`${f.name} must be a whole number.`);
  const si = f.quantity ? fromDisplay(f.quantity, v, units) : v;
  if (si < f.min - 1e-9 || si > f.max + 1e-9) throw new Bad(`${f.name} is out of range.`);
  return si;
}

function choice<T extends string>(raw: Record<string, unknown>, name: string, options: readonly T[], fallback: T): T {
  const v = raw[name];
  if (v === undefined || v === null) return fallback;
  if (!(options as readonly unknown[]).includes(v)) throw new Bad(`${name} must be one of ${options.join(', ')}.`);
  return v as T;
}

export function parseWeather(v: unknown, fallback: WeatherSpec): WeatherSpec {
  if (v === undefined) return fallback;
  if (v === 'current') return { kind: 'current' };
  const r = record(v, 'weather');
  if ('year' in r) {
    const y = r['year'];
    if (typeof y !== 'number' || !Number.isInteger(y)) throw new Bad('weather.year must be a whole year.');
    return { kind: 'year', year: y };
  }
  if ('epw' in r) return { kind: 'epw' };
  throw new Bad('weather is "current", { "year": 2024 }, or { "epw": "<file name>" } with the file attached.');
}

export function parseRun(raw: unknown, index: number, units: UnitSystem, weather: WeatherSpec): ParsedRun {
  const r = record(raw, `runs[${index}]`);
  const id = typeof r['id'] === 'string' && r['id'].length > 0 && r['id'].length <= 64 ? r['id'] : `run-${index + 1}`;
  const base = emptyProject();

  // Site: a name, coordinates, or both (coordinates win for the weather).
  const name = typeof r['site'] === 'string' ? r['site'].slice(0, 100) : null;
  const lat = r['lat'];
  const lon = r['lon'];
  const hasCoords = typeof lat === 'number' && typeof lon === 'number';
  if (hasCoords && (Math.abs(lat) > 90 || Math.abs(lon) > 180)) throw new Bad('lat and lon must be degrees.');
  if (!name && !hasCoords && parseWeather(r['weather'], weather).kind !== 'epw') throw new Bad('A run needs a site ("Boston, MA") or lat and lon.');

  // Mix: 1–5 types by % of floor area, adding to 100.
  const mixRaw = record(r['mix'], 'mix');
  const ids = BUILDING_TYPES.map((t) => t.id);
  const gains = r['gains'] === undefined ? {} : record(r['gains'], 'gains');
  const entries = Object.entries(mixRaw);
  if (entries.length < 1 || entries.length > MAX_TYPES) throw new Bad(`mix holds 1 to ${MAX_TYPES} building types.`);
  const mix: MixEntry[] = entries.map(([type, pct]) => {
    if (!(ids as readonly string[]).includes(type)) throw new Bad(`"${type}" is not a building type; GET /api/v1/building-types lists them.`);
    if (typeof pct !== 'number' || !(pct > 0) || pct > 100) throw new Bad(`mix.${type} must be a percentage above 0.`);
    const g = gains[type] === undefined ? {} : record(gains[type], `gains.${type}`);
    const overrides: { -readonly [K in OverrideKey]?: number } = {};
    for (const [key, field] of Object.entries(GAIN_FIELDS) as [OverrideKey, NumberField][]) {
      const v = number(g, field, units);
      if (v !== null) overrides[key] = v;
    }
    return { id: type as BuildingTypeId, pct, overrides: overrides as TypeOverrides };
  });
  for (const type of Object.keys(gains)) if (!(type in mixRaw)) throw new Bad(`gains.${type} names a type that is not in the mix.`);
  const total = mix.reduce((a, m) => a + m.pct, 0);
  if (Math.abs(total - 100) > 1e-6) throw new Bad(`mix adds to ${total}%, not 100%.`);

  const zone = r['climate_zone'] === undefined ? null : (choice(r, 'climate_zone', ZONES, ZONES[0]) as ClimateZone);
  const env = r['envelope'] === undefined ? {} : record(r['envelope'], 'envelope');
  const project: Project = {
    ...base,
    zone,
    zoneBasis: zone ? 'chosen' : null,
    mix,
    geometry: {
      gfa: number(r, GEOMETRY_FIELDS.gfa, units),
      storeys: number(r, GEOMETRY_FIELDS.storeys, units),
      floorToFloor: number(r, GEOMETRY_FIELDS.floorToFloor, units),
      wwr: number(r, GEOMETRY_FIELDS.wwr, units),
      formFactor: number(r, GEOMETRY_FIELDS.formFactor, units),
    },
    envelope: {
      uWall: number(env, ENVELOPE_FIELDS.uWall, units),
      uWindow: number(env, ENVELOPE_FIELDS.uWindow, units),
      uRoof: number(env, ENVELOPE_FIELDS.uRoof, units),
      uGround: number(env, ENVELOPE_FIELDS.uGround, units),
      shgc: number(env, ENVELOPE_FIELDS.shgc, units),
      slabEdgeF: number(env, ENVELOPE_FIELDS.slabEdgeF, units),
      wallColour: choice(env, 'wall_colour', COLOURS, base.envelope.wallColour),
      roofColour: choice(env, 'roof_colour', COLOURS, base.envelope.roofColour),
      wallConstruction: env['wall_assembly'] === undefined ? null : choice(env, 'wall_assembly', Object.keys(WALL_ASSEMBLIES) as (keyof typeof WALL_ASSEMBLIES)[], 'steel-stud'),
      roofConstruction: env['roof_assembly'] === undefined ? null : choice(env, 'roof_assembly', Object.keys(ROOF_ASSEMBLIES) as (keyof typeof ROOF_ASSEMBLIES)[], 'metal-deck'),
    },
    airtightness: choice(r, 'airtightness', Object.keys(LEAKAGE_GRADES) as (keyof typeof LEAKAGE_GRADES)[], base.airtightness),
    heatRecovery: choice(r, 'heat_recovery', Object.keys(HEAT_RECOVERY) as (keyof typeof HEAT_RECOVERY)[], base.heatRecovery),
    mass: choice(r, 'mass', MASSES, base.mass),
    dhwSupplyC: number(r, DHW_SUPPLY_FIELD, units),
  };
  return {
    id,
    project,
    site: { name, latitude: hasCoords ? (lat as number) : null, longitude: hasCoords ? (lon as number) : null },
    weather: parseWeather(r['weather'], weather),
  };
}

export function parseRequest(body: unknown): ParsedRequest {
  let top: Record<string, unknown>;
  try {
    top = record(body, 'The request');
  } catch {
    throw new RequestError('The request must be a JSON object: { "units": "IP", "weather": "current", "runs": [ … ] }.');
  }
  const units = top['units'] === undefined ? 'IP' : top['units'];
  if (units !== 'IP' && units !== 'SI') throw new RequestError('units must be "IP" or "SI".');
  let weather: WeatherSpec;
  try {
    weather = parseWeather(top['weather'], { kind: 'current' });
  } catch (e) {
    throw new RequestError(e instanceof Error ? e.message : String(e));
  }
  const runs = top['runs'];
  if (!Array.isArray(runs) || runs.length < 1) throw new RequestError('runs must be a list of 1 or more runs.');
  if (runs.length > MAX_RUNS) throw new RequestError(`At most ${MAX_RUNS} runs per request.`);
  const parsed: ParsedRun[] = [];
  const errors: RunError[] = [];
  const seen = new Set<string>();
  runs.forEach((raw, i) => {
    const fallbackId = typeof (raw as { id?: unknown })?.id === 'string' ? ((raw as { id: string }).id) : `run-${i + 1}`;
    try {
      const run = parseRun(raw, i, units, weather);
      if (seen.has(run.id)) throw new Bad(`id "${run.id}" is used twice.`);
      seen.add(run.id);
      parsed.push(run);
    } catch (e) {
      if (!(e instanceof Bad)) throw e;
      errors.push({ id: fallbackId, message: e.message });
    }
  });
  return { units, runs: parsed, errors };
}
