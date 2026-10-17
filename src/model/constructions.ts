/**
 * Representative wall and roof assemblies, outside to inside, for generating
 * conduction time series (`engine/rts/cts.ts`).
 *
 * THIS TOOL'S ASSEMBLIES — not ASHRAE's Ch. 18 representative constructions,
 * which arrive with the owner's tables (BACKLOG). Generated at the owner's
 * request (15 October 2026) to fill the gap until then. Property values are
 * typical published design values for each material (conductivity λ W/m·K,
 * density ρ kg/m³, specific heat c J/kg·K), rounded; the CTS is a SHAPE —
 * the run's own U-value scales it — so it is the distribution of mass and
 * resistance through the assembly that matters, not the exact U here.
 *
 * Surface films: ISO 6946 — outside R_se 0.04 m²K/W; inside R_si 0.13
 * (horizontal heat flow, walls) and 0.17 (downward, a roof gaining heat).
 */

export interface Layer {
  readonly name: string;
  /** m. Zero for a pure resistance (an air gap). */
  readonly thickness: number;
  readonly conductivity: number;
  readonly density: number;
  readonly specificHeat: number;
  /** m²K/W, for a layer given by its resistance alone. */
  readonly resistance?: number;
}

export interface Assembly {
  readonly id: string;
  readonly label: string;
  /** Outside to inside. */
  readonly layers: readonly Layer[];
  /** m²K/W. */
  readonly rOutside: number;
  readonly rInside: number;
}

const L = (name: string, mm: number, conductivity: number, density: number, specificHeat: number): Layer => ({
  name,
  thickness: mm / 1000,
  conductivity,
  density,
  specificHeat,
});
const AIR_GAP: Layer = { name: 'Air gap, 25 mm', thickness: 0, conductivity: 0, density: 0, specificHeat: 0, resistance: 0.17 };

const STEEL = (mm: number) => L(`Steel, ${mm} mm`, mm, 50, 7800, 500);
const GYPSUM = (mm: number) => L(`Gypsum board, ${mm} mm`, mm, 0.16, 800, 1090);
const MINERAL_WOOL = (mm: number) => L(`Mineral wool, ${mm} mm`, mm, 0.04, 30, 840);
const POLYISO = (mm: number) => L(`Polyisocyanurate, ${mm} mm`, mm, 0.025, 32, 1400);
const EPS = (mm: number) => L(`Expanded polystyrene, ${mm} mm`, mm, 0.035, 20, 1450);
const BRICK = (mm: number) => L(`Clay brick, ${mm} mm`, mm, 0.77, 1800, 840);
const CMU = (mm: number) => L(`Hollow concrete block, ${mm} mm`, mm, 1.0, 1100, 840);
const CONCRETE = (mm: number) => L(`Dense concrete, ${mm} mm`, mm, 1.8, 2300, 900);
const MEMBRANE = (mm: number) => L(`Bituminous membrane, ${mm} mm`, mm, 0.17, 1100, 1000);

const WALL_FILMS = { rOutside: 0.04, rInside: 0.13 };
const ROOF_FILMS = { rOutside: 0.04, rInside: 0.17 };

export const WALL_ASSEMBLIES = {
  'metal-panel': { id: 'metal-panel', label: 'Insulated metal panel', layers: [STEEL(0.6), POLYISO(75), STEEL(0.6)], ...WALL_FILMS },
  'steel-stud': { id: 'steel-stud', label: 'Steel stud, EIFS', layers: [EPS(50), GYPSUM(16), MINERAL_WOOL(90), GYPSUM(16)], ...WALL_FILMS },
  'brick-cmu': { id: 'brick-cmu', label: 'Brick veneer on insulated block', layers: [BRICK(100), AIR_GAP, POLYISO(50), CMU(200), GYPSUM(13)], ...WALL_FILMS },
  'precast-concrete': { id: 'precast-concrete', label: 'Precast concrete, insulated inside', layers: [CONCRETE(200), POLYISO(50), GYPSUM(13)], ...WALL_FILMS },
} as const satisfies Record<string, Assembly>;

export const ROOF_ASSEMBLIES = {
  'metal-deck': { id: 'metal-deck', label: 'Membrane, insulation, steel deck', layers: [MEMBRANE(10), POLYISO(100), STEEL(1)], ...ROOF_FILMS },
  'concrete-deck': { id: 'concrete-deck', label: 'Membrane, insulation, concrete deck', layers: [MEMBRANE(10), POLYISO(100), CONCRETE(150)], ...ROOF_FILMS },
} as const satisfies Record<string, Assembly>;

export type WallConstructionId = keyof typeof WALL_ASSEMBLIES;
export type RoofConstructionId = keyof typeof ROOF_ASSEMBLIES;

/** Steady-state U of an assembly, W/m²K: one over the sum of resistances. */
export function assemblyU(a: Assembly): number {
  const r = a.layers.reduce((sum, l) => sum + (l.resistance ?? l.thickness / l.conductivity), 0);
  return 1 / (a.rOutside + r + a.rInside);
}
