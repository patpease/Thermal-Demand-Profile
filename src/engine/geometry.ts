/**
 * Geometry → the five surfaces, and the perimeter/core split (PLAN §4, D16).
 *
 *   envelope       = form factor × GFA
 *   roof = ground  = GFA ÷ storeys (the footprint)
 *   wall (gross)   = envelope − roof − ground, split equally N/E/S/W
 *   window         = WWR × wall, per orientation
 *
 * Form factor is the input, not a plan shape (D16). The wall area it implies
 * gives a perimeter length P = wall ÷ (storeys × floor-to-floor), and the
 * perimeter zone is a 4.57 m (15 ft) ring inside it — ASHRAE 90.1 Appendix G
 * Table G3.1's perimeter depth for unzoned floors — on the rectangle with
 * that perimeter and footprint.
 */
import type { Geometry, Orientation } from '../model/types.ts';
import { ORIENTATIONS } from '../model/types.ts';

/** 15 ft, ASHRAE 90.1 Appendix G Table G3.1 perimeter zone depth. */
export const PERIMETER_DEPTH_M = 4.572;

/** EMU Passive's "compact" mark for small buildings (D16 cites it). */
export const COMPACT_FORM_FACTOR = 3;

export interface Surfaces {
  readonly footprint: number;
  readonly envelope: number;
  readonly roof: number;
  readonly ground: number;
  /** Gross wall per orientation, windows included. */
  readonly wallGross: Readonly<Record<Orientation, number>>;
  /** Opaque wall per orientation. */
  readonly wallOpaque: Readonly<Record<Orientation, number>>;
  readonly window: Readonly<Record<Orientation, number>>;
  /** m, the exterior perimeter the wall area implies. */
  readonly perimeterLength: number;
  /** m, gross height of the walls. */
  readonly height: number;
  /** m², all storeys. */
  readonly perimeterFloor: number;
  readonly coreFloor: number;
  /** m², the open boundary between the zones (inner ring × height). */
  readonly interface: number;
  /** m, the perimeter zone's depth (15 ft unless an experiment asks otherwise). */
  readonly perimeterDepth: number;
  /** Below a square plan's minimum, or otherwise worth saying. */
  readonly warnings: readonly string[];
}

export class GeometryError extends Error {}

/** A square plan's form factor at this GFA and storey count — the default. */
export function squarePlanFormFactor(gfa: number, storeys: number, floorToFloor: number): number {
  const footprint = gfa / storeys;
  const side = Math.sqrt(footprint);
  return (2 * footprint + 4 * side * storeys * floorToFloor) / gfa;
}

const wwrOf = (g: Geometry, o: Orientation) => (typeof g.wwr === 'number' ? g.wwr : g.wwr[o]);

/**
 * `depth` is the perimeter zone's depth; only the five-zone experiment's
 * 20 ft sensitivity (R5) passes anything but Appendix G's 15 ft.
 */
export function surfaces(g: Geometry, depth: number = PERIMETER_DEPTH_M): Surfaces {
  if (!(g.gfa > 0)) throw new GeometryError('Gross floor area must be above zero.');
  if (!Number.isInteger(g.storeys) || g.storeys < 1) throw new GeometryError('Storeys must be a whole number, at least 1.');
  if (!(g.floorToFloor > 0)) throw new GeometryError('Floor-to-floor height must be above zero.');
  for (const o of ORIENTATIONS) {
    const w = wwrOf(g, o);
    if (!(w >= 0 && w <= 0.95)) throw new GeometryError('Window-to-wall ratio must be 0–95%.');
  }

  const footprint = g.gfa / g.storeys;
  const envelope = g.formFactor * g.gfa;
  const wall = envelope - 2 * footprint;
  if (!(wall > 0)) {
    throw new GeometryError(`A form factor of ${g.formFactor} leaves no wall: roof and ground alone are ${(2 / g.storeys).toFixed(2)} × GFA.`);
  }

  const height = g.storeys * g.floorToFloor;
  const perimeterLength = wall / height;
  const warnings: string[] = [];
  const minimumWall = 4 * Math.sqrt(footprint) * height;
  if (wall < minimumWall * (1 - 1e-9)) {
    warnings.push(
      `This form factor implies ${Math.round(wall)} m² of wall, less than the ${Math.round(minimumWall)} m² a square plan of this footprint needs. No real plan has less wall than a square.`,
    );
  }

  const wallGross = {} as Record<Orientation, number>;
  const wallOpaque = {} as Record<Orientation, number>;
  const window = {} as Record<Orientation, number>;
  for (const o of ORIENTATIONS) {
    wallGross[o] = wall / 4;
    window[o] = wwrOf(g, o) * wallGross[o];
    wallOpaque[o] = wallGross[o] - window[o];
  }

  // The plan as a rectangle with this perimeter and footprint: sides a ≥ b
  // with a + b = P/2 and a·b = A (a square when the wall is below a square's).
  // The core is what is left after a ring of depth d; when a side is shorter
  // than 2d there is no core. (P·d − 4d² alone is wrong there: two negative
  // inner sides multiply to a positive "core".)
  const d = depth;
  const half = Math.max(perimeterLength / 2, 2 * Math.sqrt(footprint));
  const root = Math.sqrt(Math.max(0, half * half - 4 * footprint));
  const a = (half + root) / 2;
  const b = (half - root) / 2;
  const innerA = Math.max(0, a - 2 * d);
  const innerB = Math.max(0, b - 2 * d);
  const coreFootprint = innerA * innerB;
  const coreFloor = coreFootprint * g.storeys;
  const perimeterFloor = g.gfa - coreFloor;
  const inner = coreFootprint > 0 ? 2 * (innerA + innerB) : 0;

  return {
    footprint,
    envelope,
    roof: footprint,
    ground: footprint,
    wallGross,
    wallOpaque,
    window,
    perimeterLength,
    height,
    perimeterFloor,
    coreFloor,
    interface: inner * height,
    perimeterDepth: d,
    warnings,
  };
}
