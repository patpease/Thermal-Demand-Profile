/**
 * The 8760: reduce the labelled terms onto two ISO 13790 zones, step the year
 * with ideal loads, and attribute every hour's load back to the terms.
 *
 * Coupling. The zones exchange heat through their air nodes (W/K from
 * `terms.ts`). Each hour is solved Gauss–Seidel: perimeter against the core's
 * air temperature, core against the perimeter's, until the air temperatures
 * move less than 1 mK — the same hour, not lagged, so no energy is created at
 * the boundary. The five-zone EXPERIMENT (R5, `TermSet.links`) is the same
 * solve over more links: each zone against the sum of its neighbours.
 *
 * Attribution (PLAN §5.7). A heating hour's load is shared among the terms
 * carrying heat OUT at that hour, pro rata to their flow against the air; a
 * cooling hour's among the terms carrying heat IN. Each component column
 * therefore sums to the total by construction. Storage in the mass is not a
 * term: it shifts load in time, and the pro-rata share carries it.
 *
 * Heating and cooling are never netted: a perimeter heating while the core
 * cools reports both.
 */
import { HOURS_PER_YEAR } from '@peasestudio/weather';

import type { MassClass, TermId, ZoneId } from '../model/types.ts';
import { idealHour, splitGains, zoneConstants } from './iso13790.ts';
import type { HourDrive, ZoneConstants } from './iso13790.ts';
import type { Term, TermSet } from './terms.ts';

/** Days before 1 January simulated to settle the mass (Thermal Network Studio's 14). */
export const WARMUP_HOURS = 14 * 24;
const MAX_ITERATIONS = 12;
/** Five zones (R5 experiment): more neighbours, so more sweeps allowed. */
const MAX_ITERATIONS_MANY = 60;
const TOLERANCE_K = 1e-3;

/** Gauss–Seidel sweep order: today's perimeter then core; the faces before the core. */
const ZONE_ORDER: readonly ZoneId[] = ['perimeter', 'perimeter-N', 'perimeter-E', 'perimeter-S', 'perimeter-W', 'core'];

export const TERM_IDS: readonly TermId[] = ['walls', 'windows', 'roof', 'ground', 'infiltration', 'ventilation', 'outdoor-air', 'solar', 'people', 'lighting', 'equipment', 'interzone'];

export interface ZoneSeries {
  /** W, ≥ 0. */
  readonly heating: Float64Array;
  readonly cooling: Float64Array;
  /** °C at the end of each hour. */
  readonly airTemperature: Float64Array;
}

export interface SimulationResult {
  readonly zones: Readonly<Partial<Record<ZoneId, ZoneSeries>>>;
  /** W, both zones. */
  readonly heating: Float64Array;
  readonly cooling: Float64Array;
  /** Per term, W: the share of heating and of sensible cooling it carried. */
  readonly components: {
    readonly heating: Readonly<Record<TermId, Float64Array>>;
    readonly cooling: Readonly<Record<TermId, Float64Array>>;
  };
  /** How the within-hour coupling solve went, warm-up days included. */
  readonly convergence: {
    /** Most Gauss–Seidel sweeps any hour took. */
    readonly maxSweeps: number;
    /** Hours whose last sweep still moved an air temperature by 1 mK or more. */
    readonly unconverged: number;
    /** Largest |Σ over zones of the interzone exchange each attributed|, W: heat the boundaries created. */
    readonly maxExchangeImbalance: number;
  };
}

interface ZoneModel {
  readonly id: ZoneId;
  readonly z: ZoneConstants;
  readonly terms: readonly Term[];
}

const valueAt = (h: number | Float64Array | undefined, i: number) => (h === undefined ? 0 : typeof h === 'number' ? h : h[i]!);

/**
 * Reduce one zone's terms for one hour into the network's drive. The other
 * zone is one more conductance on the air node — the ventilation path, to the
 * other zone's air temperature — so each zone is implicit in its own air
 * temperature and only the neighbour's is iterated.
 */
function drive(m: ZoneModel, i: number, thetaE: number, hCouple: number, coupleSum: number): HourDrive {
  let hOp = 0;
  let opSum = 0;
  let hW = 0;
  let hVe = hCouple;
  // Σ h·θ over the neighbours' air temperatures.
  let veSum = coupleSum;
  let phiInt = 0;
  let phiSol = 0;
  let phiAir = 0;
  for (const t of m.terms) {
    const h = valueAt(t.h, i);
    const theta = t.theta ? t.theta[i]! : thetaE;
    if (t.path === 'opaque') {
      hOp += h;
      opSum += h * theta;
    } else if (t.path === 'window') hW += h;
    else if (t.path === 'ventilation') {
      hVe += h;
      veSum += h * theta;
    }
    if (t.gain) {
      const g = t.gain[i]!;
      if (t.node === 'internal') phiInt += g;
      else if (t.node === 'solar') phiSol += g;
      else phiAir += g;
    }
  }
  const split = splitGains(m.z, hW, phiInt, phiSol, phiAir);
  return {
    thetaE,
    thetaOp: hOp > 0 ? opSum / hOp : thetaE,
    thetaSup: hVe > 0 ? veSum / hVe : thetaE,
    hVe,
    hTrW: hW,
    ...split,
  };
}

/** Heat each term carries INTO the zone at the end of hour i, W (negative = out). */
function flows(m: ZoneModel, i: number, thetaAir: number, thetaE: number): number[] {
  return m.terms.map((t) => {
    const h = valueAt(t.h, i);
    const theta = t.theta ? t.theta[i]! : thetaE;
    return (t.path ? h * (theta - thetaAir) : 0) + (t.gain ? t.gain[i]! : 0);
  });
}

export function simulate(
  set: TermSet,
  mass: MassClass,
  thetaE: readonly number[],
  heatSet: Float64Array,
  coolSet: Float64Array,
  /**
   * Replace a zone's network constants. Only the golden test uses it — to
   * collapse the 5R1C onto Thermal Network Studio's 1R1C — so a run is still
   * a function of its input alone.
   */
  constants: Partial<Record<ZoneId, ZoneConstants>> = {},
): SimulationResult {
  const n = HOURS_PER_YEAR;
  const models: ZoneModel[] = ZONE_ORDER.filter((id) => (set.zones[id]?.af ?? 0) > 0).map((id) => ({
    id,
    z: constants[id] ?? zoneConstants(set.zones[id]!.af, mass, set.zones[id]!.hOp),
    terms: set.terms.filter((t) => t.zone === id),
  }));
  // Each zone's neighbours, by index, with the conductance between them. Two
  // zones: the one link of `coupling` — arithmetic identical to before the
  // five-zone experiment, so today's CSV bytes do not move.
  const index = new Map(models.map((m, z) => [m.id, z]));
  const links = set.links ?? (set.coupling > 0 ? [{ a: 'perimeter' as ZoneId, b: 'core' as ZoneId, h: set.coupling }] : []);
  const neighbours: { k: number; h: number }[][] = models.map(() => []);
  for (const l of links) {
    const a = index.get(l.a);
    const b = index.get(l.b);
    if (a === undefined || b === undefined || !(l.h > 0)) continue;
    neighbours[a]!.push({ k: b, h: l.h });
    neighbours[b]!.push({ k: a, h: l.h });
  }
  const coupled = neighbours.some((nb) => nb.length > 0);
  const maxIterations = !coupled ? 1 : models.length > 2 ? MAX_ITERATIONS_MANY : MAX_ITERATIONS;
  let maxSweeps = 0;
  let unconverged = 0;
  let maxExchangeImbalance = 0;

  const series = models.map(() => ({ heating: new Float64Array(n), cooling: new Float64Array(n), airTemperature: new Float64Array(n) }));
  const heating = new Float64Array(n);
  const cooling = new Float64Array(n);
  const components = {
    heating: Object.fromEntries(TERM_IDS.map((id) => [id, new Float64Array(n)])) as Record<TermId, Float64Array>,
    cooling: Object.fromEntries(TERM_IDS.map((id) => [id, new Float64Array(n)])) as Record<TermId, Float64Array>,
  };

  const thetaM = models.map(() => heatSet[n - WARMUP_HOURS]!);
  const air = models.map(() => heatSet[n - WARMUP_HOURS]!);

  for (let step = -WARMUP_HOURS; step < n; step++) {
    const i = step < 0 ? n + step : step;
    const te = thetaE[i]!;
    const results = models.map(() => null as ReturnType<typeof idealHour> | null);
    const exchange = models.map(() => 0);

    let sweeps = 0;
    let moved = 0;
    for (let k = 0; k < maxIterations; k++) {
      moved = 0;
      sweeps++;
      for (let z = 0; z < models.length; z++) {
        let hc = 0;
        let sum = 0;
        for (const nb of neighbours[z]!) {
          hc += nb.h;
          sum += nb.h * air[nb.k]!;
        }
        const r = idealHour(models[z]!.z, drive(models[z]!, i, te, hc, sum), thetaM[z]!, heatSet[i]!, coolSet[i]!);
        let ex = 0;
        for (const nb of neighbours[z]!) ex += nb.h * (air[nb.k]! - r.thetaAir);
        exchange[z] = ex;
        moved = Math.max(moved, Math.abs(r.thetaAir - air[z]!));
        air[z] = r.thetaAir;
        results[z] = r;
      }
      if (moved < TOLERANCE_K) break;
    }
    if (coupled) {
      maxSweeps = Math.max(maxSweeps, sweeps);
      if (moved >= TOLERANCE_K) unconverged++;
      // What each zone took from its neighbours, as it solved (and as the
      // interzone term carries it), sums over the building to the heat the
      // boundaries created: zero when the sweeps have converged.
      let net = 0;
      for (let z = 0; z < models.length; z++) net += exchange[z]!;
      maxExchangeImbalance = Math.max(maxExchangeImbalance, Math.abs(net));
    }

    for (let z = 0; z < models.length; z++) {
      const r = results[z]!;
      thetaM[z] = r.thetaMEnd;
      if (step < 0) continue;
      const out = series[z]!;
      out.airTemperature[i] = r.thetaAir;
      const q = r.phiHc;
      if (q > 0) out.heating[i] = q;
      else if (q < 0) out.cooling[i] = -q;
      heating[i]! += Math.max(0, q);
      cooling[i]! += Math.max(0, -q);

      if (q === 0) continue;
      const m = models[z]!;
      const f = flows(m, i, r.thetaAir, te);
      const ids = m.terms.map((t) => t.id);
      if (neighbours[z]!.length > 0) {
        f.push(exchange[z]!);
        ids.push('interzone');
      }
      const target = q > 0 ? components.heating : components.cooling;
      let total = 0;
      for (const v of f) if (q > 0 ? v < 0 : v > 0) total += Math.abs(v);
      if (total <= 0) continue;
      const load = Math.abs(q);
      for (let k = 0; k < f.length; k++) {
        const v = f[k]!;
        if (q > 0 ? v < 0 : v > 0) target[ids[k]!][i]! += (load * Math.abs(v)) / total;
      }
    }
  }

  const zones: Partial<Record<ZoneId, ZoneSeries>> = {};
  models.forEach((m, z) => (zones[m.id] = series[z]!));
  return { zones, heating, cooling, components, convergence: { maxSweeps, unconverged, maxExchangeImbalance } };
}
