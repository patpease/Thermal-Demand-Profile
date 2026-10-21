/**
 * One run: a resolved building and a weather year in, the 8760 out.
 *
 * Pure — no fetch, no DOM, no defaults reached for — so the browser's Web
 * Worker and the Cloudflare Worker run this same function on the same JSON
 * (PLAN D4, D13; the byte-identical CSV test arrives in phase 08b).
 *
 * RTS never drives anything here (PLAN §5): the design days are a separate
 * calculation from the same input (phase 03).
 */
import { HOURS_PER_YEAR, humidityRatioFromDewPoint, humidityRatioFromRh, yearProblems } from '@peasestudio/weather';
import type { WeatherYear } from '@peasestudio/weather';

import type { BuildingInput, TermId, ZoneId, Zoning } from '../model/types.ts';
import { blend } from './blend.ts';
import { dhwLoads } from './dhw.ts';
import { PERIMETER_DEPTH_M, surfaces } from './geometry.ts';
import type { Surfaces } from './geometry.ts';
import { simulate } from './simulate.ts';
import type { SimulationResult, ZoneSeries } from './simulate.ts';
import { buildTerms, LATENT_FACTOR } from './terms.ts';

export const ENGINE_VERSION = '0.3.0';

export interface Profile {
  /** W, hourly, each ≥ 0. Space heating: both zones and the coil. */
  readonly heating: Float64Array;
  readonly coolingSensible: Float64Array;
  readonly coolingLatent: Float64Array;
  readonly coolingTotal: Float64Array;
  readonly dhw: Float64Array;
  /**
   * Heating and cooling in the same hour: min(space heating, total cooling)
   * — the heat a recovery chiller could move from one to the other (D1).
   */
  readonly simultaneous: Float64Array;
  /** 1 where any of the floor is in occupied HVAC mode. */
  readonly occupied: Uint8Array;
  /** The zones' own loads, coil excluded. */
  readonly zones: Readonly<Partial<Record<ZoneId, ZoneSeries>>>;
  /** The air-handling coil's loads, W (included in the totals). */
  readonly coil: {
    readonly heating: Float64Array;
    readonly cooling: Float64Array;
    /**
     * °C entering the coil each hour: outdoor air (after any recovery)
     * mixed with return air by flow (R12). NaN when no air moves.
     */
    readonly mixedAirC: Float64Array;
  };
  /** Per term, W; each family sums to its total hour by hour. */
  readonly components: {
    readonly heating: Readonly<Record<TermId, Float64Array>>;
    readonly cooling: Readonly<Record<TermId, Float64Array>>;
  };
  readonly surfaces: Surfaces;
  readonly ground: { readonly value: number; readonly basis: 'rule-of-thumb' | 'site-mean' };
  readonly warnings: readonly string[];
  /** The within-hour zone coupling solve (see simulate.ts). */
  readonly convergence: SimulationResult['convergence'];
}

/**
 * Model options, never set by the app, the API or the CSV: the defaults are
 * the shipped model. Five zones (a perimeter zone per face + the core) is the
 * default since 18 Oct 2026 (owner, R5); 'two' (one perimeter ring + core) is
 * kept for comparison and is what a plan too small for five falls back to.
 */
export interface RunOptions {
  /** 'five' (default: a zone per face + core) or 'two' (perimeter ring + core). */
  readonly zones?: Zoning;
  /** Perimeter depth, m. Default 15 ft (90.1 Appendix G). */
  readonly perimeterDepthM?: number;
}

export class WeatherError extends Error {}

export function run(input: BuildingInput, weather: WeatherYear, options: RunOptions = {}): Profile {
  const problems = yearProblems(weather);
  if (problems.length > 0) throw new WeatherError(`The weather year is not usable: ${problems[0]}`);
  const n = HOURS_PER_YEAR;
  const s = surfaces(input.geometry, options.perimeterDepthM ?? PERIMETER_DEPTH_M);
  const b = blend(input.mix, weather.firstWeekday);
  const set = buildTerms(input, s, b, weather, options.zones ?? 'five');
  const sim = simulate(set, input.mass, weather.dryBulbC, b.heatSet, b.coolSet);

  // The air-handling coil (owner, 15 October 2026): outdoor air, after any
  // sensible recovery against the return air, brought to the supply
  // temperature. Heating it is a heating load, cooling it a cooling load —
  // both at the coil, beside the zones' own, never netted against them.
  // Supply above the outdoor air (R12) is return air mixed in before the
  // coil: cooled back to supply here, and reheated in whichever zones do
  // not need it — reheat, which the zones report as heating. The mixed air
  // is worked out every hour, from that hour's outdoor and return air.
  const coilHeating = new Float64Array(n);
  const coilCooling = new Float64Array(n);
  const mixedAirC = new Float64Array(n).fill(Number.NaN);
  const perim = sim.zones.perimeter;
  const core = sim.zones.core;
  const share = s.perimeterFloor / input.geometry.gfa;
  // Five zones: the return air is the floor-weighted mean of every zone's.
  const weighted = Object.entries(sim.zones).map(([id, z]) => ({ z: z!, af: set.zones[id as ZoneId]!.af }));
  const afTotal = weighted.reduce((a, x) => a + x.af, 0);
  const returnAir = (i: number) => weighted.reduce((a, x) => a + x.af * x.z.airTemperature[i]!, 0) / afTotal;
  for (let i = 0; i < n; i++) {
    const q = set.outdoorAir[i]!;
    const recirculated = set.supplyAir[i]! - q;
    if (q <= 0 && !(recirculated > 0)) continue;
    const te = weather.dryBulbC[i]!;
    const ret = perim
      ? core
        ? share * perim.airTemperature[i]! + (1 - share) * core.airTemperature[i]!
        : perim.airTemperature[i]!
      : returnAir(i);
    const entering = te + input.heatRecovery * (ret - te);
    let load: number;
    if (recirculated > 0) {
      const supplied = q + recirculated;
      mixedAirC[i] = (Math.max(0, q) * entering + recirculated * ret) / supplied;
      load = set.rhoCp * supplied * (input.supplyAirC - mixedAirC[i]!);
    } else {
      mixedAirC[i] = entering;
      load = set.rhoCp * q * (input.supplyAirC - entering);
    }
    if (load > 0) coilHeating[i] = load;
    else coilCooling[i] = -load;
    sim.heating[i]! += coilHeating[i]!;
    sim.cooling[i]! += coilCooling[i]!;
    sim.components.heating['outdoor-air'][i]! += coilHeating[i]!;
    sim.components.cooling['outdoor-air'][i]! += coilCooling[i]!;
  }

  // Latent (PLAN §5.6): outdoor air and infiltration against the indoor
  // humidity ratio at the hour's cooling setpoint, plus the people's moisture.
  // Dehumidification only: a negative latent hour is zero, not a credit.
  // Heat recovery is sensible-only; no latent is recovered.
  const coolingLatent = new Float64Array(n);
  const gfa = input.geometry.gfa;
  for (let i = 0; i < n; i++) {
    const p = weather.pressurePa[i]!;
    const wOut = humidityRatioFromDewPoint(Math.min(weather.dewPointC[i]!, weather.dryBulbC[i]!), p);
    const wIn = humidityRatioFromRh(b.coolSet[i]!, input.indoorRh, p);
    const air = LATENT_FACTOR * set.densityRatio * set.airflow[i]! * (wOut - wIn);
    coolingLatent[i] = Math.max(0, air + b.peopleLatent[i]! * gfa);
  }

  const coolingTotal = sim.cooling.map((v, i) => v + coolingLatent[i]!);
  const simultaneous = sim.heating.map((v, i) => Math.min(v, coolingTotal[i]!));
  const occupied = Uint8Array.from(b.occupied, (v) => (v > 0 ? 1 : 0));

  return {
    heating: sim.heating,
    coolingSensible: sim.cooling,
    coolingLatent,
    coolingTotal,
    dhw: dhwLoads(input.mix, gfa, input.dhwSupplyC, weather.dryBulbC),
    simultaneous,
    occupied,
    zones: sim.zones,
    coil: { heating: coilHeating, cooling: coilCooling, mixedAirC },
    components: sim.components,
    surfaces: s,
    ground: set.ground,
    warnings: s.warnings,
    convergence: sim.convergence,
  };
}
