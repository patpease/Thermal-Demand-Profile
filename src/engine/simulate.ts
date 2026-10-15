/**
 * The 8760: reduce the labelled terms onto two ISO 13790 zones, step the year
 * with ideal loads, and attribute every hour's load back to the terms.
 *
 * Coupling. The zones exchange heat through their air nodes (W/K from
 * `terms.ts`). Each hour is solved Gauss–Seidel: perimeter against the core's
 * air temperature, core against the perimeter's, until the air temperatures
 * move less than 1 mK — the same hour, not lagged, so no energy is created at
 * the boundary.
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
const TOLERANCE_K = 1e-3;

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
function drive(m: ZoneModel, i: number, thetaE: number, hCouple: number, thetaOther: number): HourDrive {
  let hOp = 0;
  let opSum = 0;
  let hW = 0;
  let hVe = hCouple;
  let veSum = hCouple * thetaOther;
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
  const models: ZoneModel[] = (['perimeter', 'core'] as const)
    .filter((id) => set.zones[id].af > 0)
    .map((id) => ({
      id,
      z: constants[id] ?? zoneConstants(set.zones[id].af, mass, set.zones[id].hOp),
      terms: set.terms.filter((t) => t.zone === id),
    }));
  const coupled = models.length === 2 && set.coupling > 0;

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

    for (let k = 0; k < (coupled ? MAX_ITERATIONS : 1); k++) {
      let moved = 0;
      for (let z = 0; z < models.length; z++) {
        const other = coupled ? air[1 - z]! : 0;
        const hc = coupled ? set.coupling : 0;
        const r = idealHour(models[z]!.z, drive(models[z]!, i, te, hc, other), thetaM[z]!, heatSet[i]!, coolSet[i]!);
        exchange[z] = hc * (other - r.thetaAir);
        moved = Math.max(moved, Math.abs(r.thetaAir - air[z]!));
        air[z] = r.thetaAir;
        results[z] = r;
      }
      if (moved < TOLERANCE_K) break;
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
      if (coupled) {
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
  return { zones, heating, cooling, components };
}
