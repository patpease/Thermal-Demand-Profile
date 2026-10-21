/**
 * The fifteen building types, and where each type's defaults come from.
 *
 * The ids, labels, stock pools, HVAC hours, weekend rule, setpoints and DHW
 * draw profile are Thermal Network Studio's archetypes (src/loads/), copied
 * per the suite's rule. Internal gains — densities and weekday profiles —
 * come from Heat Balance Studio's cited sheet (`gainPresets`), mapped below.
 *
 * Nothing here is a number the engine reaches for: `defaults.ts` resolves a
 * type into `TypeParams`, carrying every source with it.
 */
import type { BuildingTypeId, DayProfile, WeekendMode } from './types.ts';

export interface BuildingType {
  readonly id: BuildingTypeId;
  readonly label: string;
  readonly sector: 'residential' | 'commercial';
  /** ComStock/ResStock types pooled for the stock check and the DHW default. */
  readonly stock: { readonly dataset: 'comstock' | 'resstock'; readonly types: readonly string[] };
  /** Heat Balance Studio gain preset id — and why, where it is borrowed. */
  readonly gainPreset: string;
  readonly gainNote: string | null;
  readonly hvac: DayProfile;
  readonly weekend: WeekendMode;
  /** °C. */
  readonly setpoints: { readonly heatOccupied: number; readonly coolOccupied: number; readonly heatSetback: number; readonly coolSetback: number };
  readonly dhwProfile: DhwProfileId;
  /**
   * A type's own air, m³/s per m², where it is not the office's 62.1 line
   * with the supply equal to the outdoor air (R12). Absent: that default.
   */
  readonly air?: { readonly outdoorPerArea: number; readonly supplyPerArea: number; readonly outdoorSource: string; readonly supplySource: string };
}

const hours = (from: number, to: number): DayProfile => Array.from({ length: 24 }, (_, h) => (h >= from && h < to ? 1 : 0));
const ALWAYS: DayProfile = new Array<number>(24).fill(1);

const fToC = (f: number) => ((f - 32) * 5) / 9;
/**
 * Owner, 19 Oct 2026: heating 72 °F occupied / 70 °F setback, cooling
 * 74 °F / 76 °F — less efficient than a deep setback, but typical in
 * practice, and a sound basis for thermal demand. Hospitals hold 72 °F for
 * both, year round; hotels 72 / 74 °F, year round. Each set carries its own
 * source line, which `defaults.ts` chips; homes keep the archetype's.
 */
export const COMMERCIAL = { heatOccupied: fToC(72), coolOccupied: fToC(74), heatSetback: fToC(70), coolSetback: fToC(76) };
const HOSPITAL = { heatOccupied: fToC(72), coolOccupied: fToC(72), heatSetback: fToC(72), coolSetback: fToC(72) };
const HOTEL = { heatOccupied: fToC(72), coolOccupied: fToC(74), heatSetback: fToC(72), coolSetback: fToC(74) };
const OWNER = 'Owner decision (19 Oct 2026), typical practice:';
export const SETPOINT_SOURCES: ReadonlyMap<object, string> = new Map<object, string>([
  [COMMERCIAL, `${OWNER} 72/70 °F heating, 74/76 °F cooling, occupied/setback`],
  [HOSPITAL, `${OWNER} 72 °F heating and cooling, year round`],
  [HOTEL, `${OWNER} 72 °F heating, 74 °F cooling, year round`],
]);
const CFM_PER_FT2 = 0.0283168466 / 60 / 0.09290304;
/**
 * Owner, 21 Oct 2026 (R12): a hospital supplies 1 cfm/ft², about half of it
 * outdoor air — roughly what ASHRAE 170's air changes come to — so the coil
 * brings a mix of outdoor and return air to supply every hour, and the zones
 * reheat it.
 */
const HOSPITAL_AIR = {
  outdoorPerArea: 0.5 * CFM_PER_FT2,
  supplyPerArea: 1.0 * CFM_PER_FT2,
  outdoorSource: 'Owner decision (21 Oct 2026): 0.5 cfm/ft² outdoor air, roughly ASHRAE 170’s for a hospital',
  supplySource: 'Owner decision (21 Oct 2026): 1.0 cfm/ft² supply for a hospital, about half of it outdoor air; the rest is return air, reheated in the zones',
};
const HOME = { heatOccupied: 20.5, coolOccupied: 24.5, heatSetback: 20.5, coolSetback: 24.5 };

/** Source line for what came from Thermal Network Studio's archetypes. */
export const ARCHETYPE_SOURCE = 'Thermal Network Studio archetype (a modelling prior of this suite, not a published value)';

/**
 * DHW draw, 0–1 of the day's peak hour (Thermal Network Studio). Only the
 * SHAPE is used; the annual quantity is the stock's.
 */
export const DHW_PROFILES = {
  home: [0.1, 0.05, 0.04, 0.04, 0.08, 0.3, 0.8, 1, 0.8, 0.6, 0.45, 0.4, 0.4, 0.35, 0.3, 0.3, 0.4, 0.55, 0.75, 0.8, 0.7, 0.55, 0.4, 0.2],
  daytime: [0.05, 0.05, 0.05, 0.05, 0.05, 0.1, 0.3, 0.6, 0.9, 1, 1, 1, 1, 1, 0.9, 0.9, 0.8, 0.6, 0.3, 0.2, 0.1, 0.05, 0.05, 0.05],
  continuous: [0.4, 0.3, 0.3, 0.3, 0.4, 0.6, 0.9, 1, 0.9, 0.8, 0.8, 0.8, 0.8, 0.8, 0.8, 0.8, 0.8, 0.9, 1, 1, 0.9, 0.8, 0.6, 0.5],
  kitchen: [0.05, 0.02, 0.02, 0.02, 0.05, 0.15, 0.3, 0.5, 0.6, 0.6, 0.7, 0.9, 1, 0.9, 0.6, 0.5, 0.6, 0.8, 1, 1, 0.9, 0.6, 0.3, 0.1],
} as const satisfies Record<string, DayProfile>;

export type DhwProfileId = keyof typeof DHW_PROFILES;

const comstock = (...types: string[]) => ({ dataset: 'comstock' as const, types });
const resstock = (...types: string[]) => ({ dataset: 'resstock' as const, types });

export const BUILDING_TYPES: readonly BuildingType[] = Object.freeze([
  { id: 'single-family', label: 'Single-family home', sector: 'residential', stock: resstock('Single-Family Detached'), gainPreset: 'residential-single', gainNote: null, hvac: ALWAYS, weekend: 'same', setpoints: HOME, dhwProfile: 'home' },
  { id: 'small-multifamily', label: 'Small multifamily (2–4 units)', sector: 'residential', stock: resstock('Single-Family Attached', 'Multi-Family with 2 - 4 Units'), gainPreset: 'apartment-midrise', gainNote: 'Mid-rise Apartment gains: PNNL publishes no small multifamily model.', hvac: ALWAYS, weekend: 'same', setpoints: HOME, dhwProfile: 'home' },
  { id: 'large-multifamily', label: 'Large multifamily (5+ units)', sector: 'residential', stock: resstock('Multi-Family with 5+ Units'), gainPreset: 'apartment-midrise', gainNote: null, hvac: ALWAYS, weekend: 'same', setpoints: HOME, dhwProfile: 'home' },
  { id: 'office-small', label: 'Small office', sector: 'commercial', stock: comstock('SmallOffice'), gainPreset: 'office-small', gainNote: null, hvac: hours(6, 19), weekend: 'setback', setpoints: COMMERCIAL, dhwProfile: 'daytime' },
  { id: 'office-large', label: 'Medium or large office', sector: 'commercial', stock: comstock('MediumOffice', 'LargeOffice'), gainPreset: 'office-large', gainNote: null, hvac: hours(6, 19), weekend: 'setback', setpoints: COMMERCIAL, dhwProfile: 'daytime' },
  { id: 'retail-standalone', label: 'Standalone retail', sector: 'commercial', stock: comstock('RetailStandalone'), gainPreset: 'retail-standalone', gainNote: null, hvac: hours(7, 22), weekend: 'same', setpoints: COMMERCIAL, dhwProfile: 'daytime' },
  { id: 'retail-stripmall', label: 'Strip mall', sector: 'commercial', stock: comstock('RetailStripmall'), gainPreset: 'retail-stripmall', gainNote: null, hvac: hours(7, 22), weekend: 'same', setpoints: COMMERCIAL, dhwProfile: 'daytime' },
  { id: 'restaurant', label: 'Restaurant', sector: 'commercial', stock: comstock('FullServiceRestaurant', 'QuickServiceRestaurant'), gainPreset: 'restaurant-full', gainNote: 'Dining zone only: the kitchen is excluded (no exhaust model).', hvac: hours(6, 24), weekend: 'same', setpoints: COMMERCIAL, dhwProfile: 'kitchen' },
  { id: 'supermarket', label: 'Supermarket', sector: 'commercial', stock: comstock('Grocery'), gainPreset: 'retail-standalone', gainNote: 'Standalone Retail gains: PNNL publishes no supermarket model, and refrigeration is process cooling (v2).', hvac: hours(7, 22), weekend: 'same', setpoints: COMMERCIAL, dhwProfile: 'daytime' },
  { id: 'school-primary', label: 'Primary school', sector: 'commercial', stock: comstock('PrimarySchool'), gainPreset: 'school-primary', gainNote: null, hvac: hours(6, 21), weekend: 'setback', setpoints: COMMERCIAL, dhwProfile: 'daytime' },
  { id: 'school-secondary', label: 'Secondary school or college', sector: 'commercial', stock: comstock('SecondarySchool'), gainPreset: 'school-secondary', gainNote: null, hvac: hours(6, 21), weekend: 'setback', setpoints: COMMERCIAL, dhwProfile: 'daytime' },
  { id: 'hospital', label: 'Hospital', sector: 'commercial', stock: comstock('Hospital'), gainPreset: 'hospital', gainNote: null, hvac: ALWAYS, weekend: 'same', setpoints: HOSPITAL, dhwProfile: 'continuous', air: HOSPITAL_AIR },
  { id: 'outpatient', label: 'Outpatient clinic', sector: 'commercial', stock: comstock('Outpatient'), gainPreset: 'healthcare-outpatient', gainNote: null, hvac: hours(5, 22), weekend: 'setback', setpoints: COMMERCIAL, dhwProfile: 'daytime' },
  { id: 'hotel', label: 'Hotel', sector: 'commercial', stock: comstock('SmallHotel', 'LargeHotel'), gainPreset: 'hotel-large', gainNote: null, hvac: ALWAYS, weekend: 'same', setpoints: HOTEL, dhwProfile: 'continuous' },
  { id: 'warehouse', label: 'Warehouse', sector: 'commercial', stock: comstock('Warehouse'), gainPreset: 'warehouse', gainNote: null, hvac: hours(6, 18), weekend: 'setback', setpoints: COMMERCIAL, dhwProfile: 'daytime' },
] satisfies BuildingType[]);

export function buildingType(id: BuildingTypeId): BuildingType {
  const t = BUILDING_TYPES.find((x) => x.id === id);
  if (!t) throw new Error(`No building type "${id}"`);
  return t;
}
