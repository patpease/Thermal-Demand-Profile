/**
 * Every type the engine works in. Canonical SI throughout — W, K, °C, m²,
 * m³/s, W/m²K, J/K — converted to IP only at the display edge.
 *
 * The engine takes a fully RESOLVED input: every number stated. Defaults and
 * their sources live in `defaults.ts` and `buildingTypes.ts`; the engine never
 * reaches for one, so a run is a function of its input and nothing else, and
 * the browser and the Worker produce the same answer from the same JSON.
 */
import type { RoofConstructionId, WallConstructionId } from './constructions.ts';

export type BuildingTypeId =
  | 'single-family'
  | 'small-multifamily'
  | 'large-multifamily'
  | 'office-small'
  | 'office-large'
  | 'retail-standalone'
  | 'retail-stripmall'
  | 'restaurant'
  | 'supermarket'
  | 'school-primary'
  | 'school-secondary'
  | 'hospital'
  | 'outpatient'
  | 'hotel'
  | 'warehouse';

/** 24 fractions, hour 0 = the interval 00:00–01:00 local standard time. */
export type DayProfile = readonly number[];

export type Orientation = 'N' | 'E' | 'S' | 'W';
export const ORIENTATIONS: readonly Orientation[] = ['N', 'E', 'S', 'W'];

/** ISO 13790:2008 Table 12 construction classes. */
export type MassClass = 'very-light' | 'light' | 'medium' | 'heavy' | 'very-heavy';

/** ASHRAE Fundamentals Ch. 18 sol-air: α/h_o for a light or a dark surface. */
export type SurfaceColour = 'light' | 'dark';

/** Where a type's equipment heat lands among the zones (R11). */
export type EquipmentPlacement = 'floor' | 'perimeter';

/** How a type runs at the weekend (Thermal Network Studio's schedule families). */
export type WeekendMode = 'same' | 'setback';

/** One building type in the mix: everything that varies by use. */
export interface TypeParams {
  readonly id: BuildingTypeId | 'custom';
  readonly label: string;
  /** Fraction of gross floor area, 0–1. The mix sums to 1. */
  readonly share: number;
  readonly occupancy: {
    /** m² of floor per person at full occupancy. */
    readonly areaPerPerson: number;
    /** W per person. */
    readonly sensiblePerPerson: number;
    /** W per person. */
    readonly latentPerPerson: number;
    readonly schedule: DayProfile;
  };
  /** W/m² at a schedule value of 1. */
  readonly lighting: { readonly density: number; readonly schedule: DayProfile };
  /**
   * W/m² of the type's whole floor at a schedule value of 1 (misc and IT
   * together). `placement` says where it lands in the zones: 'floor' by
   * each zone's floor share, 'perimeter' all of it on the perimeter zones
   * (the total unchanged), the core getting none (R11).
   */
  readonly equipment: { readonly density: number; readonly schedule: DayProfile; readonly placement: EquipmentPlacement };
  readonly weekend: WeekendMode;
  readonly control: {
    /** °C. */
    readonly heatOccupied: number;
    readonly coolOccupied: number;
    readonly heatSetback: number;
    readonly coolSetback: number;
    /** 1 = occupied setpoints and outdoor air, 0 = setback and no outdoor air. */
    readonly hvac: DayProfile;
    /**
     * Morning warm-up (optimal start), hours: before each HVAC start (hvac
     * 0 → > 0) this many hours take the OCCUPIED setpoints with no outdoor
     * air; a part hour takes its share. 0 turns it off. Never `occupied`.
     */
    readonly warmupHours: number;
  };
  /**
   * ASHRAE 62.1 ventilation rate procedure: Rp × people + Ra × area, m³/s.
   * `supplyPerArea`, m³/s per m², is the air delivered to the zones at the
   * supply temperature on the HVAC schedule (R12). It is never less than the
   * outdoor air: the engine takes the larger, and any excess is return air
   * recirculated through the coil.
   */
  readonly ventilation: { readonly perPerson: number; readonly perArea: number; readonly supplyPerArea: number };
  readonly dhw: {
    /** kWh per m² of this type's floor per year, thermal. */
    readonly annualKWhPerM2: number;
    readonly profile: DayProfile;
  };
}

export interface Geometry {
  /** Gross floor area, m². */
  readonly gfa: number;
  readonly storeys: number;
  /** m. */
  readonly floorToFloor: number;
  /** Window-to-wall ratio, 0–1, overall or per orientation. */
  readonly wwr: number | Readonly<Record<Orientation, number>>;
  /** Thermal envelope area ÷ GFA (D16). */
  readonly formFactor: number;
}

export interface Envelope {
  /** W/m²K. */
  readonly uWall: number;
  readonly uWindow: number;
  readonly uRoof: number;
  readonly uGround: number;
  /** Whole-window solar heat gain coefficient at normal incidence. */
  readonly shgc: number;
  /**
   * Slab-edge F-factor, W/m·K of exposed perimeter, for the heating design
   * day (ASHRAE Ch. 18). Null: the slab is taken as U·A to the ground
   * temperature, as in the 8760, and the design day says so.
   */
  readonly slabEdgeF: number | null;
  readonly wallColour: SurfaceColour;
  readonly roofColour: SurfaceColour;
  /** Which representative assembly's CTS the cooling design day uses. */
  readonly wallConstruction: WallConstructionId;
  readonly roofConstruction: RoofConstructionId;
}

export interface BuildingInput {
  readonly mix: readonly TypeParams[];
  readonly geometry: Geometry;
  readonly envelope: Envelope;
  /** Air leakage at 75 Pa, m³/s per m² of above-grade envelope. */
  readonly leakage75: number;
  /** Sensible heat recovery effectiveness on outdoor air, 0–1. */
  readonly heatRecovery: number;
  readonly mass: MassClass;
  /** Carpeted floors, for the Ch. 18 RTF column (owner, 17 Oct 2026: carpet by default). */
  readonly carpet: boolean;
  /** Indoor relative humidity held in cooling, % (PLAN §5: 50%). */
  readonly indoorRh: number;
  /** DHW supply temperature, °C. */
  readonly dhwSupplyC: number;
  /**
   * Temperature the air-handling coil delivers outdoor air to the zones at,
   * °C. Owner's assumption (15 October 2026): 55 °F (12.8 °C).
   */
  readonly supplyAirC: number;
}

/** What the engine adds up. Ids are the CSV component column names. */
export type TermId =
  | 'walls'
  | 'windows'
  | 'roof'
  | 'ground'
  | 'infiltration'
  | 'ventilation'
  | 'outdoor-air'
  | 'solar'
  | 'people'
  | 'lighting'
  | 'equipment'
  | 'interzone';

/**
 * The 8760's zones. The default since 18 Oct 2026 (owner, R5) is five: the
 * core and a perimeter zone per face, named by the face. The two-zone model
 * (`perimeter`, `core`) is the fallback for a plan too small for five.
 */
export type ZoneId = 'perimeter' | 'core' | 'perimeter-N' | 'perimeter-E' | 'perimeter-S' | 'perimeter-W';

/** The 8760's zoning: five (default) or two (the fallback and the comparison). */
export type Zoning = 'two' | 'five';
