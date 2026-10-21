/**
 * The API's run fields, ONE table (phase 08b): the request parser, the JSON
 * Schema and the API page's field list all read it, and so does "copy this
 * page as an API run" (io/apiRun.ts) — a field cannot be spelt two ways.
 *
 * Values arrive in the request's `units` (PLAN §8: `"units":"IP"` means
 * square feet and Btu/h·ft²·°F) and are converted to canonical SI here, once.
 * A field the run leaves out is MISSING, exactly as on the page: the API
 * never fills a value the page would not (rule 8).
 */
import type { Quantity } from '../model/units.ts';
import type { OverrideKey } from '../model/project.ts';

export interface NumberField {
  readonly name: string;
  readonly quantity: Quantity | null;
  /** Canonical SI bounds, checked after conversion. */
  readonly min: number;
  readonly max: number;
  readonly integer?: boolean;
  readonly description: string;
}

export const MAX_RUNS = 10;

export const GEOMETRY_FIELDS = {
  gfa: { name: 'gfa', quantity: 'area', min: 1, max: 5e6, description: 'Gross floor area.' },
  storeys: { name: 'storeys', quantity: null, min: 1, max: 200, integer: true, description: 'Storeys above grade.' },
  floorToFloor: { name: 'floor_to_floor', quantity: 'length', min: 2, max: 20, description: 'Floor-to-floor height.' },
  wwr: { name: 'wwr', quantity: null, min: 0, max: 0.95, description: 'Window-to-wall ratio, a fraction (0.40), all orientations.' },
  formFactor: { name: 'form_factor', quantity: null, min: 0.05, max: 20, description: 'Thermal envelope area ÷ gross floor area. Left out: a square plan at this area, storeys and height.' },
} as const satisfies Record<string, NumberField>;

export const ENVELOPE_FIELDS = {
  uWall: { name: 'u_wall', quantity: 'uValue', min: 0.01, max: 10, description: 'Opaque wall U-value.' },
  uWindow: { name: 'u_window', quantity: 'uValue', min: 0.01, max: 10, description: 'Window U-value.' },
  uRoof: { name: 'u_roof', quantity: 'uValue', min: 0.01, max: 10, description: 'Roof U-value.' },
  uGround: { name: 'u_ground', quantity: 'uValue', min: 0.01, max: 10, description: 'Ground-floor U-value.' },
  shgc: { name: 'shgc', quantity: null, min: 0.05, max: 0.9, description: 'Window solar heat gain coefficient.' },
  slabEdgeF: { name: 'slab_edge_f', quantity: 'linearConductance', min: 0.01, max: 5, description: 'Slab-edge F-factor for the heating design day. Optional.' },
} as const satisfies Record<string, NumberField>;

export const GAIN_FIELDS: Record<OverrideKey, NumberField> = {
  areaPerPerson: { name: 'area_per_person', quantity: 'area', min: 0.5, max: 10_000, description: 'Floor area per person.' },
  sensiblePerPerson: { name: 'sensible_per_person', quantity: 'power', min: 0, max: 500, description: 'Sensible heat per person.' },
  latentPerPerson: { name: 'latent_per_person', quantity: 'power', min: 0, max: 500, description: 'Latent heat per person.' },
  lighting: { name: 'lighting_density', quantity: 'powerDensity', min: 0, max: 100, description: 'Lighting power density.' },
  equipment: { name: 'equipment_density', quantity: 'powerDensity', min: 0, max: 500, description: 'Equipment power density.' },
  dhwKWhPerM2: { name: 'dhw_annual_intensity', quantity: 'energyIntensity', min: 0, max: 2000, description: 'Annual hot water per floor area.' },
  heatOccupied: { name: 'heating_setpoint', quantity: 'temperature', min: 5, max: 30, description: 'Occupied heating setpoint.' },
  coolOccupied: { name: 'cooling_setpoint', quantity: 'temperature', min: 15, max: 35, description: 'Occupied cooling setpoint.' },
  heatSetback: { name: 'heating_setback', quantity: 'temperature', min: 0, max: 30, description: 'Setback heating setpoint.' },
  coolSetback: { name: 'cooling_setback', quantity: 'temperature', min: 15, max: 40, description: 'Setback cooling setpoint.' },
  supplyAir: {
    name: 'supply_airflow',
    quantity: 'airflowIntensity',
    min: 0,
    max: 0.03,
    description: 'Supply airflow per floor area, at the supply temperature, on the HVAC schedule. Left out: the outdoor air (62.1). Above it, the rest is return air through the coil, and the zones reheat what they do not need.',
  },
};

export const DHW_SUPPLY_FIELD: NumberField = { name: 'dhw_supply_temperature', quantity: 'temperature', min: 40, max: 90, description: 'Hot water supply temperature. Left out: the default assumption (the page shows it).' };
