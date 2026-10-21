/**
 * A building type resolved into engine inputs, with every value's source.
 *
 * A value either has a source a reader can follow, or it is listed in
 * `missing` and the UI says so — never a plausible number standing in for an
 * unknown one (CLAUDE.md rule 8). The engine needs a number either way, so a
 * missing value enters as 0 and the run carries the list.
 */
import { buildingType, ARCHETYPE_SOURCE, SETPOINT_SOURCES, DHW_PROFILES } from './buildingTypes.ts';
import { PEOPLE_DEFAULT, peopleW, TABLE_1_SOURCE } from './ch18Gains.ts';
import { GAIN_PRESETS } from './generated/gainPresets.ts';
import { DHW_PNNL, DHW_PNNL_SOURCE } from './generated/dhwPnnl.ts';
import { STOCK, STOCK_RELEASES } from './generated/stock.ts';
import type { RoofConstructionId, WallConstructionId } from './constructions.ts';
import type { BuildingTypeId, MassClass, TypeParams } from './types.ts';
import type { ClimateZone } from './zones.ts';

/** 1 cfm = 4.71947 × 10⁻⁴ m³/s; 1 ft² = 0.09290304 m². */
const M3S_PER_CFM = 0.0283168466 / 60;
const M2_PER_FT2 = 0.09290304;

/**
 * ASHRAE 62.1 office line (Table 6.2.2.1): 5 cfm/person and 0.06 cfm/ft²,
 * as Heat Balance Studio carries it. Applied to EVERY type until the per-type
 * rows are supplied (BACKLOG open item) — said so in `sources`.
 */
export const VENTILATION_62_1_OFFICE = {
  perPerson: 5 * M3S_PER_CFM,
  perArea: (0.06 * M3S_PER_CFM) / M2_PER_FT2,
  source: 'ASHRAE 62.1 Table 6.2.2.1, office space (5 cfm/person, 0.06 cfm/ft²) — the office line, used for every type until per-type rows are supplied',
} as const;

/**
 * Morning warm-up before each scheduled HVAC start (owner, 18 Oct 2026): the
 * prototypes' 2 h early start (PNNL-23269 §2.4.5), stepped to the occupied
 * setpoints (90.1 §6.4.3.3.3, Guideline 36 §5.3.7), outdoor air closed until
 * occupancy (90.1-2022 §6.4.3.4.2). The design days do not use it.
 */
export const WARMUP = {
  hours: 2,
  source:
    'PNNL-23269 (2014) §2.4.5: the prototypes start HVAC 2 h before occupancy; occupied setpoints as a step from the start, per ASHRAE 90.1-2016/2022 §6.4.3.3.3 (Optimum Start Controls) and ASHRAE Guideline 36-2021 §5.3.7; outdoor air closed until occupancy, per ASHRAE 90.1-2022 §6.4.3.4.2',
} as const;

/** PNNL-18898 leakage grades at 75 Pa, m³/s per m² of above-grade envelope (Heat Balance Studio). */
export const LEAKAGE_GRADES = {
  leaky: { cfm75: 1.8, source: 'ASHRAE 90.1-2004 baseline; PNNL-18898 uses it as its modelling baseline' },
  typical: { cfm75: 0.4, source: 'ASHRAE 90.1-2010 onward and the IECC, continuous air barrier' },
  tight: { cfm75: 0.08, source: 'Passive House' },
} as const;

export const leakage75 = (grade: keyof typeof LEAKAGE_GRADES) => (LEAKAGE_GRADES[grade].cfm75 * M3S_PER_CFM) / M2_PER_FT2;

/**
 * Sensible heat recovery effectiveness: the middle of each device's range
 * (IBPSA-USA BEMP training table, as Heat Balance Studio carries it).
 */
export const HEAT_RECOVERY = {
  none: 0,
  'run-around': 0.56,
  plate: 0.6,
  wheel: 0.75,
} as const;

/**
 * Which generated CTS assembly a building starts on, by its ISO 13790 mass
 * class — THIS TOOL'S choice (the owner can change it per building), so the
 * cooling design day uses the generated CTS (owner, 15 Oct 2026) from the
 * first run. Light buildings get the stud wall and steel deck; heavier ones
 * masonry or concrete over a concrete deck.
 */
export const CONSTRUCTION_BY_MASS = {
  'very-light': { wall: 'metal-panel', roof: 'metal-deck' },
  light: { wall: 'steel-stud', roof: 'metal-deck' },
  medium: { wall: 'precast-concrete', roof: 'metal-deck' },
  heavy: { wall: 'brick-cmu', roof: 'concrete-deck' },
  'very-heavy': { wall: 'brick-cmu', roof: 'concrete-deck' },
} as const satisfies Record<MassClass, { wall: WallConstructionId; roof: RoofConstructionId }>;

/** Owner, 17 Oct 2026: one Table 1 row for every type's people. */
const PEOPLE_SOURCE = `${TABLE_1_SOURCE}: ${PEOPLE_DEFAULT.activity} (${PEOPLE_DEFAULT.sensible}/${PEOPLE_DEFAULT.latent} Btu/h sensible/latent)`;

export interface ResolvedType {
  readonly params: TypeParams;
  /** Field path → where its default came from. */
  readonly sources: Readonly<Record<string, string>>;
  /** Fields with no source yet: entered as 0 and shown as missing. */
  readonly missing: readonly string[];
}

/** PNNL's names for its prototypes, as the source line prints them. */
const PROTOTYPE_NAMES: Record<string, string> = {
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

const CITY_NAMES: Record<string, string> = { ElPaso: 'El Paso', SanDiego: 'San Diego', NewYork: 'New York', GreatFalls: 'Great Falls', InternationalFalls: 'International Falls' };

/**
 * The annual hot water default (owner, 17 Oct 2026): for a commercial type
 * with a PNNL prototype, PNNL's published 90.1-2019 result — the water
 * heaters' delivered (use side) heat per m² for the zone's city
 * (generated/dhwPnnl.ts). Otherwise — residential types, the supermarket, or
 * a cell PNNL's files lack — the stock's intensity, as before.
 */
export function dhwDefault(id: BuildingTypeId, zone: ClimateZone): { value: number; source: string } {
  const stock = STOCK[id][zone];
  const pnnl = DHW_PNNL[id]?.[zone];
  if (pnnl) {
    const names = pnnl.prototypes.map((p) => PROTOTYPE_NAMES[p] ?? p);
    const combined = names.length > 1 ? `${names.join(' + ')} prototypes, floor-area-weighted` : `${names[0]} prototype`;
    return { value: pnnl.kWhPerM2, source: `${DHW_PNNL_SOURCE} ${combined}, ${CITY_NAMES[pnnl.city] ?? pnnl.city} (zone ${zone}): water heater delivered (use side)` };
  }
  const borrowed = stock.borrowedFrom ? `, zone ${stock.borrowedFrom}'s numbers (too few models in ${zone})` : '';
  const why =
    id in DHW_PNNL
      ? ` (PNNL's 90.1-2019 files have no ${zone} result for this type)`
      : buildingType(id).sector === 'commercial'
        ? ' (PNNL publishes no prototype for this type)'
        : '';
  return { value: stock.dhw, source: `${STOCK_RELEASES}, via Thermal Network Studio${borrowed}${why}` };
}

/** The design outdoor air of a type, m³/s per m² of its floor: 62.1's Rp × people + Ra. */
export function designOutdoorAir(t: Pick<TypeParams, 'occupancy' | 'ventilation'>): number {
  const people = t.occupancy.areaPerPerson > 0 ? t.ventilation.perPerson / t.occupancy.areaPerPerson : 0;
  return people + t.ventilation.perArea;
}

/** R12: the supply airflow's default is the outdoor air the tool has always supplied. */
export const SUPPLY_AIR_SOURCE =
  'Derived: equal to the outdoor air (ASHRAE 62.1 VRP at design occupancy), delivered at the supply temperature on the HVAC schedule. Enter a higher supply to model reheat';

/** R11: where equipment heat lands, 'floor' unless the type says otherwise. */
export const EQUIPMENT_FLOOR_SOURCE = 'By each zone’s floor share';

export function typeDefaults(id: BuildingTypeId, zone: ClimateZone, share = 1): ResolvedType {
  const t = buildingType(id);
  const g = GAIN_PRESETS.find((p) => p.id === t.gainPreset);
  if (!g) throw new Error(`No gain preset "${t.gainPreset}" for ${id}`);
  const dhw = dhwDefault(id, zone);
  const missing: string[] = [];
  const need = (v: number | null, field: string) => {
    if (v === null) missing.push(field);
    return v ?? 0;
  };
  const params: TypeParams = {
    id,
    label: t.label,
    share,
    occupancy: {
      areaPerPerson: need(g.areaPerPerson.value, 'occupancy.areaPerPerson'),
      // Owner, 17 Oct 2026: Ch. 18 Table 1's standing/walking row for every type.
      sensiblePerPerson: peopleW(PEOPLE_DEFAULT).sensible,
      latentPerPerson: peopleW(PEOPLE_DEFAULT).latent,
      schedule: g.schedules.occupancy.values,
    },
    lighting: { density: need(g.lighting.value, 'lighting.density'), schedule: g.schedules.lighting.values },
    equipment: {
      density: need(g.miscEquipment.value, 'equipment.density') + (g.itEquipment.value ?? 0),
      schedule: g.schedules.miscEquipment.values,
      placement: t.equipmentPlacement?.value ?? 'floor',
    },
    weekend: t.weekend,
    control: { ...t.setpoints, hvac: t.hvac, warmupHours: WARMUP.hours },
    ventilation: { perPerson: VENTILATION_62_1_OFFICE.perPerson, perArea: VENTILATION_62_1_OFFICE.perArea, supplyPerArea: 0 },
    dhw: { annualKWhPerM2: dhw.value, profile: DHW_PROFILES[t.dhwProfile] },
  };
  // The supply follows the outdoor air of the people the type is designed for.
  const resolved: TypeParams = { ...params, ventilation: { ...params.ventilation, supplyPerArea: designOutdoorAir(params) } };
  return {
    params: resolved,
    sources: {
      'occupancy.areaPerPerson': g.areaPerPerson.citation,
      'occupancy.sensiblePerPerson': PEOPLE_SOURCE,
      'occupancy.latentPerPerson': PEOPLE_SOURCE,
      'occupancy.schedule': g.schedules.occupancy.source,
      'lighting.density': g.lighting.citation,
      'lighting.schedule': g.schedules.lighting.source,
      'equipment.density': g.miscEquipment.citation,
      'equipment.schedule': g.schedules.miscEquipment.source,
      gains: t.gainNote ?? `Heat Balance Studio gain sheet, ${g.label}`,
      control: SETPOINT_SOURCES.get(t.setpoints) ?? ARCHETYPE_SOURCE,
      'control.warmupHours': WARMUP.source,
      weekend: ARCHETYPE_SOURCE,
      ventilation: VENTILATION_62_1_OFFICE.source,
      'ventilation.supplyPerArea': SUPPLY_AIR_SOURCE,
      'equipment.placement': t.equipmentPlacement?.source ?? EQUIPMENT_FLOOR_SOURCE,
      'dhw.annualKWhPerM2': dhw.source,
      'dhw.profile': ARCHETYPE_SOURCE,
    },
    missing,
  };
}
