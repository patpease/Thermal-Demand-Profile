/**
 * The labelled terms (rule 4). Each term is one physical thing — a surface, an
 * air flow, a gain — on one zone, carried as a conductance to its own driving
 * temperature and/or a gain into one node. `simulate.ts` reduces whatever
 * list it is handed; adding a term is a push here, not surgery there, and the
 * CSV's component columns and the stacked charts are these ids.
 *
 * Zoning (D1): the perimeter takes the walls, windows and the sun through
 * them; roof, ground, infiltration and internal gains go to each zone by its
 * floor share. A building too small to have a core is one perimeter zone.
 *
 * Outdoor air (owner, 15 October 2026 — refines D1, which put it all in the
 * core): conditioned at the air-handling coil to the supply temperature
 * (55 °F), then delivered to BOTH zones by floor share. In a zone it is the
 * `ventilation` term — air arriving at 12.8 °C, which cools whatever zone it
 * enters and rarely meets a core's cooling alone; at the coil it is the
 * `outdoor-air` term (run.ts), heating or cooling outdoor air to supply. That
 * is how a load calculation reports it, and why a perimeter can heat while
 * the core cools.
 */
import { HOURS_PER_YEAR, standardPressure } from '@peasestudio/weather';
import type { WeatherYear } from '@peasestudio/weather';

import type { BuildingInput, Orientation, TermId, ZoneId, Zoning } from '../model/types.ts';
import { ORIENTATIONS } from '../model/types.ts';
import type { BlendedHours } from './blend.ts';
import type { Surfaces } from './geometry.ts';
import { AZIMUTH, horizontalIrradiance, SOL_AIR, sunPosition, verticalIrradiance, windowSolar } from './solar.ts';

export type Path = 'opaque' | 'window' | 'ventilation';
export type GainNode = 'internal' | 'solar' | 'air';

export interface Term {
  readonly id: TermId;
  readonly zone: ZoneId;
  /** Conductance, W/K, on one of the network's three outdoor paths. */
  readonly path?: Path;
  readonly h?: number | Float64Array;
  /** Driving temperature of that conductance, °C. */
  readonly theta?: Float64Array;
  /** Gain, W, into one node class. */
  readonly gain?: Float64Array;
  readonly node?: GainNode;
}

/**
 * Infiltration in service from a 75 Pa leakage rate: PNNL-18898's single
 * factor (Gowri, Winiarski and Jarnagin, 2009), as Heat Balance Studio uses.
 */
export const INFILTRATION_DESIGN_PRESSURE_FACTOR = 0.112;

/** ρ·c_p of air at sea level, J/m³K (1.2 kg/m³ × 1006 J/kgK). */
export const AIR_HEAT_CAPACITY = 1.2 * 1006;

/**
 * ASHRAE Fundamentals Ch. 18: q_l = 3010 · Q · ΔW (W, L/s, kg/kg) at standard
 * air, so 3.01 × 10⁶ W per m³/s per kg/kg.
 */
export const LATENT_FACTOR = 3.01e6;

/**
 * The ground under the slab: Heat Balance Studio's resolver — the 55 °F
 * (12.8 °C) rule of thumb, unless the site's mean air temperature, floored at
 * freezing, sits more than 3 K from it, in which case that mean. One value for
 * the year: the slab sees the deep ground, which barely moves.
 */
export function groundTemperature(dryBulbC: readonly number[]): { value: number; basis: 'rule-of-thumb' | 'site-mean' } {
  const ruleOfThumb = ((55 - 32) * 5) / 9;
  const mean = Math.max(0, dryBulbC.reduce((a, b) => a + b, 0) / dryBulbC.length);
  return Math.abs(mean - ruleOfThumb) <= 3 ? { value: ruleOfThumb, basis: 'rule-of-thumb' } : { value: mean, basis: 'site-mean' };
}

/** An open boundary between two zones' air nodes, W/K. */
export interface ZoneLink {
  readonly a: ZoneId;
  readonly b: ZoneId;
  readonly h: number;
}

export interface TermSet {
  readonly terms: readonly Term[];
  readonly zones: Readonly<Partial<Record<ZoneId, { readonly af: number; readonly hOp: number }>>>;
  /** W/K between the two air nodes (two-zone model). */
  readonly coupling: number;
  /**
   * Every zone-to-zone conductance. Absent: the two-zone model's one link,
   * perimeter ↔ core, of `coupling`. The five-zone experiment (R5) lists
   * each face ↔ core and each face ↔ its two neighbours across the mitre.
   */
  readonly links?: readonly ZoneLink[];
  /** Building outdoor + infiltration air for the latent term, m³/s hourly. */
  readonly airflow: Float64Array;
  /** Outdoor air through the coil, m³/s hourly. */
  readonly outdoorAir: Float64Array;
  /** Supply air to the zones, m³/s hourly, ≥ the outdoor air; the rest is return air (R12). */
  readonly supplyAir: Float64Array;
  /** ρ·c_p at the site, J/m³K. */
  readonly rhoCp: number;
  readonly ground: { readonly value: number; readonly basis: 'rule-of-thumb' | 'site-mean' };
  /** Density relative to sea level, from the site elevation. */
  readonly densityRatio: number;
}

/**
 * The open boundary between perimeter and core: two ISO 6946 internal surface
 * films (R_si = 0.13 m²K/W each) and nothing between them, 3.85 W/m²K. THIS
 * TOOL'S modelling choice, not a published coupling: the weakest a partition
 * with no wall can be, which keeps the zones as distinct as the plan allows
 * and so does not understate simultaneous heating and cooling (BACKLOG).
 */
export const INTERZONE_W_PER_M2K = 1 / (2 * 0.13);

/** The five-zone experiment's face zones, in ORIENTATIONS order. */
export const FACE_ZONE: Readonly<Record<Orientation, ZoneId>> = { N: 'perimeter-N', E: 'perimeter-E', S: 'perimeter-S', W: 'perimeter-W' };

export function buildTerms(input: BuildingInput, s: Surfaces, b: BlendedHours, w: WeatherYear, zoning: Zoning = 'two'): TermSet {
  // Five zones need a core to mitre against (owner, R5: too small for all
  // five, fall back to the two-zone model — perimeter and core, or the
  // perimeter alone when no core fits either). With equal faces, a core means
  // every face is longer than two depths, so each trapezoid exists.
  if (zoning === 'five' && s.coreFloor > 0 && s.perimeterLength / 4 > 2 * s.perimeterDepth) return buildFiveZoneTerms(input, s, b, w);
  const n = HOURS_PER_YEAR;
  const { envelope: e } = input;
  const gfa = input.geometry.gfa;
  const hasCore = s.coreFloor > 0;
  const pShare = s.perimeterFloor / gfa;
  const cShare = 1 - pShare;
  const densityRatio = standardPressure(w.site.elevation) / 101325;
  const rhoCp = AIR_HEAT_CAPACITY * densityRatio;

  // Sun and the sol-air temperatures, once per hour.
  const wallSolAir = new Float64Array(n);
  const roofSolAir = new Float64Array(n);
  const solarGain = new Float64Array(n);
  const wallH = ORIENTATIONS.reduce((a, o) => a + e.uWall * s.wallOpaque[o], 0);
  const aw = e.wallColour === 'dark' ? SOL_AIR.alphaOverHo.dark : SOL_AIR.alphaOverHo.light;
  const ar = e.roofColour === 'dark' ? SOL_AIR.alphaOverHo.dark : SOL_AIR.alphaOverHo.light;
  for (let i = 0; i < n; i++) {
    const day = Math.floor(i / 24) + 1;
    const sun = sunPosition(day, (i % 24) + 0.5, w.site.latitude, w.site.longitude, w.site.standardOffsetHours);
    const to = w.dryBulbC[i]!;
    let weighted = 0;
    let gain = 0;
    for (const o of ORIENTATIONS) {
      const irr = verticalIrradiance(sun, AZIMUTH[o], w.dniWm2[i]!, w.dhiWm2[i]!, w.ghiWm2[i]!);
      weighted += e.uWall * s.wallOpaque[o] * (to + aw * (irr.beam + irr.diffuse) - SOL_AIR.longwaveVertical);
      gain += s.window[o] * windowSolar(irr, e.shgc);
    }
    wallSolAir[i] = wallH > 0 ? weighted / wallH : to;
    const roof = horizontalIrradiance(sun, w.dniWm2[i]!, w.dhiWm2[i]!);
    roofSolAir[i] = to + ar * (roof.beam + roof.diffuse) - SOL_AIR.longwaveHorizontal;
    solarGain[i] = gain;
  }

  const outdoor = Float64Array.from(w.dryBulbC);
  const ground = groundTemperature(w.dryBulbC);
  const groundTheta = new Float64Array(n).fill(ground.value);
  const windowH = ORIENTATIONS.reduce((a, o) => a + e.uWindow * s.window[o], 0);
  const wallGross = ORIENTATIONS.reduce((a, o) => a + s.wallGross[o], 0);

  // Infiltration over the above-grade envelope (walls, windows, roof).
  const leak = input.leakage75 * INFILTRATION_DESIGN_PRESSURE_FACTOR;
  const infPerimeter = leak * (wallGross + s.roof * (hasCore ? pShare : 1));
  const infCore = hasCore ? leak * s.roof * cShare : 0;

  const scaled = (series: Float64Array, factor: number) => series.map((v) => v * factor * gfa);
  const terms: Term[] = [];
  const zonesWith: [ZoneId, number][] = hasCore ? [['perimeter', pShare], ['core', cShare]] : [['perimeter', 1]];

  terms.push({ id: 'walls', zone: 'perimeter', path: 'opaque', h: wallH, theta: wallSolAir });
  terms.push({ id: 'windows', zone: 'perimeter', path: 'window', h: windowH, theta: outdoor });
  terms.push({ id: 'solar', zone: 'perimeter', gain: solarGain, node: 'solar' });
  for (const [zone, share] of zonesWith) {
    terms.push({ id: 'roof', zone, path: 'opaque', h: e.uRoof * s.roof * share, theta: roofSolAir });
    terms.push({ id: 'ground', zone, path: 'opaque', h: e.uGround * s.ground * share, theta: groundTheta });
    terms.push({ id: 'people', zone, gain: scaled(b.people, share), node: 'internal' });
    terms.push({ id: 'lighting', zone, gain: scaled(b.lighting, share), node: 'internal' });
    terms.push({ id: 'equipment', zone, gain: equipmentFor(b, gfa, share, zone === 'perimeter' ? 1 : 0), node: 'internal' });
  }
  terms.push({ id: 'infiltration', zone: 'perimeter', path: 'ventilation', h: rhoCp * infPerimeter, theta: outdoor });
  if (hasCore) terms.push({ id: 'infiltration', zone: 'core', path: 'ventilation', h: rhoCp * infCore, theta: outdoor });

  // Supply air (the outdoor air, or more: R12), delivered to each zone by
  // floor share at the supply temperature. The coil is in run.ts.
  const oa = b.outdoorAir.map((v) => v * gfa);
  const sa = b.supplyAir.map((v) => v * gfa);
  const supply = new Float64Array(n).fill(input.supplyAirC);
  for (const [zone, share] of zonesWith) {
    terms.push({ id: 'ventilation', zone, path: 'ventilation', h: sa.map((q) => rhoCp * q * share), theta: supply });
  }

  const hOp = (zone: ZoneId) =>
    terms.filter((t) => t.zone === zone && t.path === 'opaque').reduce((a, t) => a + (t.h as number), 0);

  return {
    terms,
    zones: {
      perimeter: { af: s.perimeterFloor, hOp: hOp('perimeter') },
      core: { af: s.coreFloor, hOp: hasCore ? hOp('core') : 0 },
    },
    coupling: hasCore ? INTERZONE_W_PER_M2K * s.interface : 0,
    airflow: oa.map((q) => q + leak * (wallGross + s.roof)),
    outdoorAir: oa,
    supplyAir: sa,
    rhoCp,
    ground,
    densityRatio,
  };
}

/**
 * A zone's equipment, W: its floor share of the floor-placed part, plus
 * `perimeterShare` of the perimeter-only part (R11) — 1 for the two-zone
 * ring, ¼ for each face, 0 for the core. With no core the ring has it all.
 */
function equipmentFor(b: BlendedHours, gfa: number, share: number, perimeterShare: number): Float64Array {
  const out = b.equipment.map((v) => v * share * gfa);
  if (perimeterShare > 0) for (let i = 0; i < out.length; i++) if (b.equipmentPerimeter[i]! > 0) out[i]! += b.equipmentPerimeter[i]! * perimeterShare * gfa;
  return out;
}

/**
 * The five-zone EXPERIMENT (owner R5, 18 October 2026): the perimeter ring
 * split into one zone per face, corners mitred at 45° as PNNL's prototypes
 * are zoned. Faces stay equal (geometry.ts gives each a quarter of the wall),
 * so each face zone takes a quarter of today's perimeter floor; the
 * perimeter/core split is today's.
 *
 *   face zone   its own opaque wall (to its own sol-air), its windows, the
 *               sun through them, its wall's infiltration
 *   by footprint / floor share (a quarter of the perimeter's each)
 *               roof, ground, roof infiltration, people, lighting,
 *               equipment, outdoor air
 *   links       face ↔ core across a quarter of today's interface; face ↔
 *               each neighbour across the mitre, d·√2 × height per corner;
 *               both at INTERZONE_W_PER_M2K, today's conductance per m²
 *
 * Term ids are today's: a face's walls are `walls`, its share of the
 * exchange is `interzone`, so the CSV's columns do not change.
 */
function buildFiveZoneTerms(input: BuildingInput, s: Surfaces, b: BlendedHours, w: WeatherYear): TermSet {
  const n = HOURS_PER_YEAR;
  const { envelope: e } = input;
  const gfa = input.geometry.gfa;
  const pShare = s.perimeterFloor / gfa;
  const cShare = 1 - pShare;
  const faceShare = pShare / 4;
  const densityRatio = standardPressure(w.site.elevation) / 101325;
  const rhoCp = AIR_HEAT_CAPACITY * densityRatio;

  const wallSolAir = Object.fromEntries(ORIENTATIONS.map((o) => [o, new Float64Array(n)])) as Record<Orientation, Float64Array>;
  const solarGain = Object.fromEntries(ORIENTATIONS.map((o) => [o, new Float64Array(n)])) as Record<Orientation, Float64Array>;
  const roofSolAir = new Float64Array(n);
  const aw = e.wallColour === 'dark' ? SOL_AIR.alphaOverHo.dark : SOL_AIR.alphaOverHo.light;
  const ar = e.roofColour === 'dark' ? SOL_AIR.alphaOverHo.dark : SOL_AIR.alphaOverHo.light;
  for (let i = 0; i < n; i++) {
    const day = Math.floor(i / 24) + 1;
    const sun = sunPosition(day, (i % 24) + 0.5, w.site.latitude, w.site.longitude, w.site.standardOffsetHours);
    const to = w.dryBulbC[i]!;
    for (const o of ORIENTATIONS) {
      const irr = verticalIrradiance(sun, AZIMUTH[o], w.dniWm2[i]!, w.dhiWm2[i]!, w.ghiWm2[i]!);
      wallSolAir[o][i] = to + aw * (irr.beam + irr.diffuse) - SOL_AIR.longwaveVertical;
      solarGain[o][i] = s.window[o] * windowSolar(irr, e.shgc);
    }
    const roof = horizontalIrradiance(sun, w.dniWm2[i]!, w.dhiWm2[i]!);
    roofSolAir[i] = to + ar * (roof.beam + roof.diffuse) - SOL_AIR.longwaveHorizontal;
  }

  const outdoor = Float64Array.from(w.dryBulbC);
  const ground = groundTemperature(w.dryBulbC);
  const groundTheta = new Float64Array(n).fill(ground.value);
  const wallGross = ORIENTATIONS.reduce((a, o) => a + s.wallGross[o], 0);
  const leak = input.leakage75 * INFILTRATION_DESIGN_PRESSURE_FACTOR;

  const scaled = (series: Float64Array, factor: number) => series.map((v) => v * factor * gfa);
  const oa = b.outdoorAir.map((v) => v * gfa);
  const sa = b.supplyAir.map((v) => v * gfa);
  const supply = new Float64Array(n).fill(input.supplyAirC);
  const terms: Term[] = [];
  const zonesWith: [ZoneId, number][] = [...ORIENTATIONS.map((o) => [FACE_ZONE[o], faceShare] as [ZoneId, number]), ['core', cShare]];

  for (const o of ORIENTATIONS) {
    const zone = FACE_ZONE[o];
    terms.push({ id: 'walls', zone, path: 'opaque', h: e.uWall * s.wallOpaque[o], theta: wallSolAir[o] });
    terms.push({ id: 'windows', zone, path: 'window', h: e.uWindow * s.window[o], theta: outdoor });
    terms.push({ id: 'solar', zone, gain: solarGain[o], node: 'solar' });
  }
  for (const [zone, share] of zonesWith) {
    terms.push({ id: 'roof', zone, path: 'opaque', h: e.uRoof * s.roof * share, theta: roofSolAir });
    terms.push({ id: 'ground', zone, path: 'opaque', h: e.uGround * s.ground * share, theta: groundTheta });
    terms.push({ id: 'people', zone, gain: scaled(b.people, share), node: 'internal' });
    terms.push({ id: 'lighting', zone, gain: scaled(b.lighting, share), node: 'internal' });
    terms.push({ id: 'equipment', zone, gain: equipmentFor(b, gfa, share, zone === 'core' ? 0 : 0.25), node: 'internal' });
  }
  for (const o of ORIENTATIONS) {
    terms.push({ id: 'infiltration', zone: FACE_ZONE[o], path: 'ventilation', h: rhoCp * leak * (s.wallGross[o] + s.roof * faceShare), theta: outdoor });
  }
  terms.push({ id: 'infiltration', zone: 'core', path: 'ventilation', h: rhoCp * leak * s.roof * cShare, theta: outdoor });
  for (const [zone, share] of zonesWith) {
    terms.push({ id: 'ventilation', zone, path: 'ventilation', h: sa.map((q) => rhoCp * q * share), theta: supply });
  }

  const hOp = (zone: ZoneId) => terms.filter((t) => t.zone === zone && t.path === 'opaque').reduce((a, t) => a + (t.h as number), 0);
  const zones: Partial<Record<ZoneId, { af: number; hOp: number }>> = { core: { af: s.coreFloor, hOp: hOp('core') } };
  for (const o of ORIENTATIONS) zones[FACE_ZONE[o]] = { af: s.perimeterFloor / 4, hOp: hOp(FACE_ZONE[o]) };

  const toCore = (INTERZONE_W_PER_M2K * s.interface) / 4;
  const corner = INTERZONE_W_PER_M2K * s.perimeterDepth * Math.SQRT2 * s.height;
  const links: ZoneLink[] = ORIENTATIONS.map((o) => ({ a: FACE_ZONE[o], b: 'core' as ZoneId, h: toCore }));
  for (let k = 0; k < 4; k++) links.push({ a: FACE_ZONE[ORIENTATIONS[k]!], b: FACE_ZONE[ORIENTATIONS[(k + 1) % 4]!], h: corner });

  return {
    terms,
    zones,
    coupling: INTERZONE_W_PER_M2K * s.interface,
    links,
    airflow: oa.map((q) => q + leak * (wallGross + s.roof)),
    outdoorAir: oa,
    supplyAir: sa,
    rhoCp,
    ground,
    densityRatio,
  };
}
