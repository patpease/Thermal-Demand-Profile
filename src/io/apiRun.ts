/**
 * "Copy this page as a run" (PLAN §8, §9): the current page as the body of a
 * `POST /api/v1/profiles` request, one run, in the units on screen — the
 * plan's request shape, with every value the page holds so the API can
 * reproduce it rather than fall back to defaults.
 *
 * The API itself is phase 08b; its schema starts from this shape, and a test
 * there will run this output. Until then this is the contract's first draft.
 */
import { fromDisplay, toDisplay } from '../model/units.ts';
import type { Quantity, UnitSystem } from '../model/units.ts';
import type { OverrideKey, Place, Project, WeatherMode } from '../model/project.ts';

const OVERRIDE_FIELDS: Record<OverrideKey, { name: string; q: Quantity | null }> = {
  areaPerPerson: { name: 'area_per_person', q: 'area' },
  sensiblePerPerson: { name: 'sensible_per_person', q: 'power' },
  latentPerPerson: { name: 'latent_per_person', q: 'power' },
  lighting: { name: 'lighting_density', q: 'powerDensity' },
  equipment: { name: 'equipment_density', q: 'powerDensity' },
  dhwKWhPerM2: { name: 'dhw_annual_intensity', q: 'energyIntensity' },
  heatOccupied: { name: 'heating_setpoint', q: 'temperature' },
  coolOccupied: { name: 'cooling_setpoint', q: 'temperature' },
  heatSetback: { name: 'heating_setback', q: 'temperature' },
  coolSetback: { name: 'cooling_setback', q: 'temperature' },
};

const sig = (v: number) => Number(v.toPrecision(6));

export interface ApiRunRequest {
  readonly units: UnitSystem;
  readonly weather: 'current' | { readonly year: number } | { readonly epw: string };
  readonly runs: readonly Record<string, unknown>[];
}

/** The page as one run. Values that are not set are left out, so the API reports them missing, as the page does. */
export function apiRun(project: Project, place: Place | null, weather: { mode: WeatherMode; year: number | null; file: string | null }, units: UnitSystem, id = 'run-1'): ApiRunRequest {
  const show = (q: Quantity, si: number | null) => (si === null ? undefined : sig(toDisplay(q, si, units)));
  const p = project;
  const g = p.geometry;
  const e = p.envelope;
  const gains = Object.fromEntries(
    p.mix
      .filter((m) => Object.keys(m.overrides).length > 0)
      .map((m) => [
        m.id,
        Object.fromEntries(
          (Object.entries(m.overrides) as [OverrideKey, number][]).map(([k, v]) => [OVERRIDE_FIELDS[k].name, OVERRIDE_FIELDS[k].q ? sig(toDisplay(OVERRIDE_FIELDS[k].q!, v, units)) : v]),
        ),
      ]),
  );
  const run: Record<string, unknown> = {
    id,
    ...(place ? { site: place.label, lat: Math.round(place.latitude * 1e5) / 1e5, lon: Math.round(place.longitude * 1e5) / 1e5 } : {}),
    ...(p.zone ? { climate_zone: p.zone } : {}),
    mix: Object.fromEntries(p.mix.map((m) => [m.id, sig(m.pct)])),
    gfa: show('area', g.gfa),
    storeys: g.storeys ?? undefined,
    floor_to_floor: show('length', g.floorToFloor),
    wwr: g.wwr === null ? undefined : sig(g.wwr),
    form_factor: g.formFactor === null ? undefined : sig(g.formFactor),
    envelope: {
      u_wall: show('uValue', e.uWall),
      u_window: show('uValue', e.uWindow),
      u_roof: show('uValue', e.uRoof),
      u_ground: show('uValue', e.uGround),
      shgc: e.shgc ?? undefined,
      slab_edge_f: show('linearConductance', e.slabEdgeF),
      wall_colour: e.wallColour,
      roof_colour: e.roofColour,
      ...(e.wallConstruction ? { wall_assembly: e.wallConstruction } : {}),
      ...(e.roofConstruction ? { roof_assembly: e.roofConstruction } : {}),
    },
    airtightness: p.airtightness,
    heat_recovery: p.heatRecovery,
    mass: p.mass,
    ...(p.dhwSupplyC !== null ? { dhw_supply_temperature: show('temperature', p.dhwSupplyC) } : {}),
    ...(Object.keys(gains).length ? { gains } : {}),
  };
  const weatherField = weather.mode === 'actual' && weather.year ? { year: weather.year } : weather.mode === 'file' && weather.file ? { epw: weather.file } : weather.mode === 'sample' ? { year: 2024 } : 'current';
  // JSON drops the undefined fields: the API sees them as not given.
  return JSON.parse(JSON.stringify({ units, weather: weatherField, runs: [run] })) as ApiRunRequest;
}

/** Back to SI, for the round-trip test and, in 08b, the API's own reader. */
export const fromRunValue = (q: Quantity, v: number, units: UnitSystem) => fromDisplay(q, v, units);
