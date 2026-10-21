/**
 * `GET /api/v1/schema` and `GET /api/v1/building-types` (PLAN §8), built from
 * the same tables the parser reads (fields.ts) and the page resolves
 * (defaults.ts), so the documentation cannot drift from what runs.
 */
import { BUILDING_TYPES } from '../model/buildingTypes.ts';
import { ROOF_ASSEMBLIES, WALL_ASSEMBLIES } from '../model/constructions.ts';
import { HEAT_RECOVERY, LEAKAGE_GRADES, typeDefaults } from '../model/defaults.ts';
import { LABELS, toDisplay } from '../model/units.ts';
import type { UnitSystem } from '../model/units.ts';
import type { OverrideKey } from '../model/project.ts';
import { ZONES } from '../model/zones.ts';
import { DHW_SUPPLY_FIELD, ENVELOPE_FIELDS, GAIN_FIELDS, GEOMETRY_FIELDS, MAX_RUNS } from './fields.ts';
import type { NumberField } from './fields.ts';

const num = (f: NumberField, units: UnitSystem) => {
  const unit = f.quantity ? LABELS[units][f.quantity] : f.name === 'wwr' || f.name === 'shgc' ? 'fraction' : '';
  const bound = (v: number) => (f.quantity ? Number(toDisplay(f.quantity, v, units).toPrecision(4)) : v);
  // ft²/ton and R are reciprocals; none of these are, so the bounds keep their order.
  return { type: f.integer ? 'integer' : 'number', minimum: bound(f.min), maximum: bound(f.max), description: unit ? `${f.description} (${unit})` : f.description };
};

const object = (fields: readonly NumberField[], units: UnitSystem) => Object.fromEntries(fields.map((f) => [f.name, num(f, units)]));

export function inputSchema(units: UnitSystem = 'IP') {
  const types = BUILDING_TYPES.map((t) => t.id);
  const weather = {
    description: '"current" (a typical year from the last ten, ISO 15927-4), an actual year, or an attached EPW.',
    oneOf: [
      { const: 'current' },
      { type: 'object', properties: { year: { type: 'integer', minimum: 1940 } }, required: ['year'], additionalProperties: false },
      { type: 'object', properties: { epw: { type: 'string', description: 'The EPW file attached to a multipart request, field "epw".' } }, required: ['epw'], additionalProperties: false },
    ],
  };
  const run = {
    type: 'object',
    description:
      'One building. Values are in the request\'s units. A value left out is MISSING: the run reports it rather than guess one (floor area, storeys, floor-to-floor, window-to-wall ratio, the four U-values and the SHGC are required).',
    required: ['mix'],
    additionalProperties: false,
    properties: {
      id: { type: 'string', maxLength: 64, description: 'Names the run in the CSV\'s run_id column.' },
      site: { type: 'string', description: '"Boston, MA". The match used is reported in the CSV.' },
      lat: { type: 'number', minimum: -90, maximum: 90 },
      lon: { type: 'number', minimum: -180, maximum: 180 },
      climate_zone: { enum: [...ZONES], description: 'Left out: the county\'s 2021 IECC zone (US sites found by name), else from the weather\'s degree days.' },
      mix: {
        type: 'object',
        description: '1–5 building types by % of gross floor area, adding to 100.',
        propertyNames: { enum: types },
        additionalProperties: { type: 'number', exclusiveMinimum: 0, maximum: 100 },
        minProperties: 1,
        maxProperties: 5,
      },
      ...object(Object.values(GEOMETRY_FIELDS), units),
      envelope: {
        type: 'object',
        additionalProperties: false,
        properties: {
          ...object(Object.values(ENVELOPE_FIELDS), units),
          wall_colour: { enum: ['light', 'dark'], default: 'dark' },
          roof_colour: { enum: ['light', 'dark'], default: 'dark' },
          wall_assembly: { enum: Object.keys(WALL_ASSEMBLIES), description: 'Left out: by mass class.' },
          roof_assembly: { enum: Object.keys(ROOF_ASSEMBLIES), description: 'Left out: by mass class.' },
        },
      },
      airtightness: { enum: Object.keys(LEAKAGE_GRADES), default: 'typical' },
      heat_recovery: { enum: Object.keys(HEAT_RECOVERY), default: 'none' },
      mass: { enum: ['very-light', 'light', 'medium', 'heavy', 'very-heavy'], default: 'medium' },
      [DHW_SUPPLY_FIELD.name]: num(DHW_SUPPLY_FIELD, units),
      gains: {
        type: 'object',
        description: 'Per type in the mix: values in place of its cited defaults.',
        propertyNames: { enum: types },
        additionalProperties: { type: 'object', additionalProperties: false, properties: object(Object.values(GAIN_FIELDS), units) },
      },
      weather,
    },
  };
  return {
    $schema: 'https://json-schema.org/draft/2020-12/schema',
    title: 'Thermal Demand Profile Studio — POST /api/v1/profiles',
    type: 'object',
    required: ['runs'],
    additionalProperties: false,
    properties: {
      units: { enum: ['IP', 'SI'], default: 'IP', description: 'The units every value in the runs is given in, and the CSV is written in.' },
      weather,
      runs: { type: 'array', minItems: 1, maxItems: MAX_RUNS, items: run },
    },
  };
}

/** The fifteen types, each with its cited defaults in the asked units and its hot water by zone. */
export function buildingTypes(units: UnitSystem = 'IP') {
  return BUILDING_TYPES.map((t) => {
    const d = typeDefaults(t.id, '5A');
    const p = d.params;
    const value = (key: OverrideKey, si: number) => {
      const f = GAIN_FIELDS[key];
      const path = { areaPerPerson: 'occupancy.areaPerPerson', sensiblePerPerson: 'occupancy.sensiblePerPerson', latentPerPerson: 'occupancy.latentPerPerson', lighting: 'lighting.density', equipment: 'equipment.density', supplyAir: 'ventilation.supplyPerArea' }[key as string];
      const missing = path ? d.missing.includes(path) : false;
      return {
        value: missing ? null : Number((f.quantity ? toDisplay(f.quantity, si, units) : si).toPrecision(6)),
        unit: f.quantity ? LABELS[units][f.quantity] : '',
        source: missing ? 'missing: no published source in the tool yet' : (path ? d.sources[path] : d.sources['control']) ?? '',
      };
    };
    return {
      id: t.id,
      label: t.label,
      sector: t.sector,
      defaults: {
        area_per_person: value('areaPerPerson', p.occupancy.areaPerPerson),
        sensible_per_person: value('sensiblePerPerson', p.occupancy.sensiblePerPerson),
        latent_per_person: value('latentPerPerson', p.occupancy.latentPerPerson),
        lighting_density: value('lighting', p.lighting.density),
        equipment_density: value('equipment', p.equipment.density),
        heating_setpoint: value('heatOccupied', p.control.heatOccupied),
        cooling_setpoint: value('coolOccupied', p.control.coolOccupied),
        heating_setback: value('heatSetback', p.control.heatSetback),
        cooling_setback: value('coolSetback', p.control.coolSetback),
        supply_airflow: value('supplyAir', p.ventilation.supplyPerArea),
      },
      dhw_annual_intensity_by_zone: {
        unit: LABELS[units].energyIntensity,
        source: typeDefaults(t.id, '5A').sources['dhw.annualKWhPerM2'] ?? '',
        values: Object.fromEntries(ZONES.map((z) => [z, Number(toDisplay('energyIntensity', typeDefaults(t.id, z).params.dhw.annualKWhPerM2, units).toPrecision(4))])),
      },
    };
  });
}
