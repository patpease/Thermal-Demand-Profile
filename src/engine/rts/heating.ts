/**
 * The heating design day: ASHRAE Fundamentals Ch. 18's steady-state method at
 * the 99.6% dry bulb. Conduction U·A·Δt through every element, the slab by
 * its edge F-factor where one is given, infiltration, and outdoor air — no
 * credit for the sun or for internal gains, because the design hour may be
 * dark and empty. The ASHRAE heating day is isothermal, so the load is the
 * same in all 24 hours.
 *
 * Outdoor air follows the 8760's coil (owner, 15 Oct): the coil heats it from
 * outdoors (after any sensible recovery) to the 55 °F supply, and the zones
 * heat it from supply to room. The two add to ρc_p·Q·(t_i − t_o), less what
 * recovery returns.
 */
import type { BuildingInput, TermId } from '../../model/types.ts';
import { ORIENTATIONS } from '../../model/types.ts';
import type { Surfaces } from '../geometry.ts';
import { AIR_HEAT_CAPACITY, INFILTRATION_DESIGN_PRESSURE_FACTOR } from '../terms.ts';
import type { DesignConditions } from './conditions.ts';

export interface HeatingDesign {
  /** W, the same in every hour. */
  readonly load: number;
  readonly hourly: readonly number[];
  readonly components: Readonly<Partial<Record<TermId, number>>>;
  /** °C. */
  readonly outdoor: number;
  readonly indoor: number;
  readonly basis: string;
  /** How the slab was taken. */
  readonly slab: 'f-factor' | 'u-to-ground';
}

export function designHeating(
  input: BuildingInput,
  s: Surfaces,
  d: DesignConditions,
  options: { designOutdoorAir: number; designSupplyAir?: number; groundC: number; densityRatio: number },
): HeatingDesign {
  const e = input.envelope;
  const to = d.heating.dryBulb;
  const ti = input.mix.reduce((a, t) => a + t.share * t.control.heatOccupied, 0);
  const dt = ti - to;
  const rhoCp = AIR_HEAT_CAPACITY * options.densityRatio;

  const wallOpaque = ORIENTATIONS.reduce((a, o) => a + s.wallOpaque[o], 0);
  const window = ORIENTATIONS.reduce((a, o) => a + s.window[o], 0);
  const wallGross = ORIENTATIONS.reduce((a, o) => a + s.wallGross[o], 0);
  const infiltration = input.leakage75 * INFILTRATION_DESIGN_PRESSURE_FACTOR * (wallGross + s.roof);
  const q = options.designOutdoorAir;
  const entering = to + input.heatRecovery * (ti - to);
  // R12: supply above the outdoor air is return air at room temperature.
  // The zones reheat the whole supply from 55 °F; the coil heats the mix.
  const recirculated = Math.max(0, (options.designSupplyAir ?? q) - q);

  const raw: Partial<Record<TermId, number>> = {
    walls: e.uWall * wallOpaque * dt,
    windows: e.uWindow * window * dt,
    roof: e.uRoof * s.roof * dt,
    ground: e.slabEdgeF !== null ? e.slabEdgeF * s.perimeterLength * dt : e.uGround * s.ground * (ti - options.groundC),
    infiltration: rhoCp * infiltration * dt,
    ventilation: rhoCp * (q + recirculated) * (ti - input.supplyAirC),
    'outdoor-air': Math.max(0, rhoCp * q * (input.supplyAirC - entering) + rhoCp * recirculated * (input.supplyAirC - ti)),
  };
  // A term that would warm the room on the design hour (a slab over ground
  // warmer than the room) is no credit: no gain is taken on a heating day.
  const components = Object.fromEntries(Object.entries(raw).map(([k, v]) => [k, Math.max(0, v)])) as Partial<Record<TermId, number>>;
  const load = Object.values(components).reduce((a, b) => a + b, 0);
  return {
    load,
    hourly: new Array<number>(24).fill(load),
    components,
    outdoor: to,
    indoor: ti,
    basis: d.heating.basis,
    slab: e.slabEdgeF !== null ? 'f-factor' : 'u-to-ground',
  };
}
