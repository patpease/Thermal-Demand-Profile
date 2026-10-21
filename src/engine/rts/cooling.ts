/**
 * The cooling design days by the radiant time series method, ASHRAE
 * Handbook—Fundamentals (2021) Ch. 18 — for the 21st of each month May–
 * October at that month's 0.4% condition, reporting the highest (PLAN §5).
 * A block load at the occupied cooling setpoint, its radiant parts through
 * two zones' RTF (owner, 17 Oct 2026): the perimeter takes Table 19/20's
 * exterior columns at the building's % glass, the core Table 19's interior
 * columns. Walls, windows, sun and infiltration are the perimeter's; roof,
 * people, lights, equipment and outdoor air divide by floor share.
 *
 * For each hour θ of the design day:
 *   1. heat gains — conduction through walls and roof from sol-air by the
 *      CTS, window conduction, beam and diffuse sun through glass, people,
 *      lighting, equipment, infiltration, outdoor air in the zone at supply
 *      and at the coil;
 *   2. each gain split radiant/convective by its fraction;
 *   3. Q_θ = Σ convective_θ + Σ_j r_j · radiant_{θ−j}, the solar RTF for
 *      beam through glass and the nonsolar RTF for everything else.
 *
 * The day is periodic, so θ − j wraps to the previous day — which is the
 * method's own assumption (a design day preceded by identical days). Every
 * term is converted on its own, so the components sum to the total exactly.
 *
 * The block is the coil plus each zone's cooling (R14): a zone that its
 * supply air overcools that hour reheats, and adds nothing — it never
 * cancels the coil's load, as the 8760 never nets them either.
 *
 * Floors on grade are taken as no cooling load (Ch. 18 treats slab heat gain
 * as negligible). Sun position and the glazing function are solar.ts's — the
 * SAME code the 8760 uses (PLAN §5).
 */
import { humidityRatioFromRh, humidityRatioFromWetBulb, MONTH_START_DAY } from '@peasestudio/weather';
import type { WeatherSite } from '@peasestudio/weather';

import type { BuildingInput, TermId } from '../../model/types.ts';
import { ORIENTATIONS } from '../../model/types.ts';
import type { Surfaces } from '../geometry.ts';
import { AZIMUTH, horizontalIrradiance, ISO_13790_F_W, SOL_AIR, sunPosition, verticalIrradiance } from '../solar.ts';
import { AIR_HEAT_CAPACITY, INFILTRATION_DESIGN_PRESSURE_FACTOR, LATENT_FACTOR } from '../terms.ts';
import { clearSky, designDryBulbs } from './clearSky.ts';
import type { CoolingDay, DesignConditions } from './conditions.ts';
import { CTS_SOURCE, GENERATED_CTS } from './generated/cts.ts';
import { checkTables, exteriorAt, RTS_CLASS, windowRadiant } from './tables.ts';
import type { RtsTables } from './tables.ts';

export interface CoolingDesignDay {
  readonly month: number;
  readonly condition: CoolingDay;
  /** W per hour (index i = the hour ending i + 1, local standard time). */
  readonly sensible: readonly number[];
  readonly latent: readonly number[];
  readonly total: readonly number[];
  /** W per hour, per term; each hour sums to `sensible`. */
  readonly components: Readonly<Partial<Record<TermId, readonly number[]>>>;
  /**
   * W, sensible, before any zone is set to zero for reheating (R14): the
   * perimeter's and the core's own loads (negative = that zone reheats) and
   * the coil's. Their sum is the netted block the method used to report.
   */
  readonly zones: { readonly perimeter: readonly number[]; readonly core: readonly number[]; readonly coil: readonly number[] };
  readonly peak: number;
  readonly peakHour: number;
}

export interface CoolingDesign {
  readonly months: readonly CoolingDesignDay[];
  /** The month with the highest total peak. */
  readonly worst: CoolingDesignDay;
  readonly tablesSource: string;
  readonly ctsSource: string;
}

/** Periodic convolution of a 24-hour series with a 24-term time series. */
export function periodic(series: readonly number[], kernel: readonly number[]): number[] {
  return series.map((_, θ) => kernel.reduce((a, r, j) => a + r * series[(θ - j + 24) % 24]!, 0));
}

interface Gain {
  readonly id: TermId;
  readonly q: readonly number[];
  readonly radiant: number;
  readonly rtf: 'solar' | 'nonsolar';
  /** Perimeter only, or divided with the core by floor share. */
  readonly zone: 'perimeter' | 'shared';
}

/** One weekday hour of the mix's schedules, per m² of the whole floor. */
function mixHour(input: BuildingInput, h: number) {
  let people = 0;
  let peopleLatent = 0;
  let lighting = 0;
  let equipment = 0;
  let outdoorAir = 0;
  let supplyAir = 0;
  for (const t of input.mix) {
    const ppl = t.occupancy.schedule[h]! / t.occupancy.areaPerPerson;
    people += t.share * ppl * t.occupancy.sensiblePerPerson;
    peopleLatent += t.share * ppl * t.occupancy.latentPerPerson;
    lighting += t.share * t.lighting.density * t.lighting.schedule[h]!;
    equipment += t.share * t.equipment.density * t.equipment.schedule[h]!;
    const oaRate = t.ventilation.perPerson / t.occupancy.areaPerPerson + t.ventilation.perArea;
    outdoorAir += t.share * t.control.hvac[h]! * oaRate;
    // As blend.ts: the supply is never below the outdoor air (R12).
    supplyAir += t.share * t.control.hvac[h]! * (t.ventilation.supplyPerArea > oaRate * (1 + 1e-9) ? t.ventilation.supplyPerArea : oaRate);
  }
  return { people, peopleLatent, lighting, equipment, outdoorAir, supplyAir };
}

export function designCooling(
  input: BuildingInput,
  s: Surfaces,
  site: WeatherSite,
  d: DesignConditions,
  tables: RtsTables,
  options: { densityRatio: number },
): CoolingDesign {
  checkTables(tables);
  const e = input.envelope;
  const gfa = input.geometry.gfa;
  const rhoCp = AIR_HEAT_CAPACITY * options.densityRatio;
  const latentFactor = LATENT_FACTOR * options.densityRatio;
  const trc = input.mix.reduce((a, t) => a + t.share * t.control.coolOccupied, 0);
  const wIn = humidityRatioFromRh(trc, input.indoorRh, d.pressurePa);
  const aw = SOL_AIR.alphaOverHo[e.wallColour];
  const ar = SOL_AIR.alphaOverHo[e.roofColour];
  const wallGross = ORIENTATIONS.reduce((a, o) => a + s.wallGross[o], 0);
  const infiltration = input.leakage75 * INFILTRATION_DESIGN_PRESSURE_FACTOR * (wallGross + s.roof);
  const cls = RTS_CLASS[input.mass];
  const carpet = input.carpet ? 'carpet' : 'no-carpet';
  const windowArea = ORIENTATIONS.reduce((a, o) => a + s.window[o], 0);
  const glassPct = wallGross > 0 ? (100 * windowArea) / wallGross : 0;
  const rtf = exteriorAt(tables, cls, carpet, glassPct);
  const interior = tables.interior[cls][carpet];
  const coreShare = gfa > 0 ? s.coreFloor / gfa : 0;
  const rWindow = windowRadiant(tables, e.shgc);
  const cts = tables.cts ?? { wall: GENERATED_CTS.walls[e.wallConstruction].cts, roof: GENERATED_CTS.roofs[e.roofConstruction].cts };
  const ctsSource = tables.cts ? tables.source : `${CTS_SOURCE}: ${GENERATED_CTS.walls[e.wallConstruction].label}; ${GENERATED_CTS.roofs[e.roofConstruction].label}`;

  const months = d.cooling.map((c): CoolingDesignDay => {
    const n = MONTH_START_DAY[c.month - 1]! + 21; // the 21st, day of year 1–365
    const to = designDryBulbs(c.maxDryBulb, c.dailyRange);
    // Humidity ratio held at the design condition's all day (MCWB at the max).
    const wOut = humidityRatioFromWetBulb(c.maxDryBulb, c.wetBulb, d.pressurePa);

    const wallSolAir: number[][] = ORIENTATIONS.map(() => []);
    const roofSolAir: number[] = [];
    const beam: number[] = [];
    const diffuse: number[] = [];
    for (let h = 0; h < 24; h++) {
      const sun = sunPosition(n, h + 0.5, site.latitude, site.longitude, site.standardOffsetHours);
      const sky = clearSky(n, sun.altitude, c.taus);
      const ghi = sky.dni * Math.max(0, sun.up) + sky.dhi;
      let b = 0;
      let df = 0;
      ORIENTATIONS.forEach((o, k) => {
        const irr = verticalIrradiance(sun, AZIMUTH[o], sky.dni, sky.dhi, ghi);
        wallSolAir[k]!.push(to[h]! + aw * (irr.beam + irr.diffuse) - SOL_AIR.longwaveVertical);
        b += s.window[o] * e.shgc * ISO_13790_F_W * irr.beam;
        df += s.window[o] * e.shgc * ISO_13790_F_W * irr.diffuse;
      });
      const roof = horizontalIrradiance(sun, sky.dni, sky.dhi);
      roofSolAir.push(to[h]! + ar * (roof.beam + roof.diffuse) - SOL_AIR.longwaveHorizontal);
      beam.push(b);
      diffuse.push(df);
    }

    // Opaque conduction: the CTS applied to U·A·(t_e − t_rc), periodic.
    const wallGain = periodic(
      Array.from({ length: 24 }, (_, h) => ORIENTATIONS.reduce((a, o, k) => a + e.uWall * s.wallOpaque[o] * (wallSolAir[k]![h]! - trc), 0)),
      cts.wall,
    );
    const roofGain = periodic(roofSolAir.map((t) => e.uRoof * s.roof * (t - trc)), cts.roof);

    const hours = Array.from({ length: 24 }, (_, h) => mixHour(input, h));
    const oa = hours.map((x) => x.outdoorAir * gfa);
    const recirculated = hours.map((x) => Math.max(0, x.supplyAir - x.outdoorAir) * gfa);
    const r = tables.radiant;
    const gains: Gain[] = [
      { id: 'walls', q: wallGain, radiant: r.wallConduction, rtf: 'nonsolar', zone: 'perimeter' },
      { id: 'roof', q: roofGain, radiant: r.roofConduction, rtf: 'nonsolar', zone: 'shared' },
      { id: 'windows', q: to.map((t) => e.uWindow * windowArea * (t - trc)), radiant: rWindow, rtf: 'nonsolar', zone: 'perimeter' },
      { id: 'solar', q: beam, radiant: r.solarBeam, rtf: 'solar', zone: 'perimeter' },
      // Diffuse sun is grouped with window conduction (Ch. 18 §9.1, Table 14).
      { id: 'solar', q: diffuse, radiant: rWindow, rtf: 'nonsolar', zone: 'perimeter' },
      { id: 'people', q: hours.map((x) => x.people * gfa), radiant: r.people, rtf: 'nonsolar', zone: 'shared' },
      { id: 'lighting', q: hours.map((x) => x.lighting * gfa), radiant: r.lighting, rtf: 'nonsolar', zone: 'shared' },
      { id: 'equipment', q: hours.map((x) => x.equipment * gfa), radiant: r.equipment, rtf: 'nonsolar', zone: 'shared' },
      { id: 'infiltration', q: to.map((t) => rhoCp * infiltration * (t - trc)), radiant: 0, rtf: 'nonsolar', zone: 'perimeter' },
      // Outdoor air arrives in the space at supply temperature; the coil
      // takes it there from outdoors (after any recovery against the room).
      { id: 'ventilation', q: oa.map((q) => rhoCp * q * (input.supplyAirC - trc)), radiant: 0, rtf: 'nonsolar', zone: 'shared' },
      // The coil cools the hour's mixed air (outdoor after recovery, plus any
      // return air: R12) to supply; it never heats on a cooling day.
      {
        id: 'outdoor-air',
        q: oa.map((q, h) => {
          const entering = to[h]! + input.heatRecovery * (trc - to[h]!);
          const rec = recirculated[h]!;
          return rec > 0 ? rhoCp * Math.max(0, q * (entering - input.supplyAirC) + rec * (trc - input.supplyAirC)) : rhoCp * q * Math.max(0, entering - input.supplyAirC);
        }),
        radiant: 0,
        rtf: 'nonsolar',
        zone: 'shared',
      },
    ];
    // R12: supply above the outdoor air reaches the space at supply temperature too.
    if (recirculated.some((q) => q > 0)) {
      gains.push({ id: 'ventilation', q: recirculated.map((q) => rhoCp * q * (input.supplyAirC - trc)), radiant: 0, rtf: 'nonsolar', zone: 'shared' });
    }

    // Each term lands in the perimeter, the core or the coil (R14, owner
    // 21 Oct 2026). A zone whose supply air overcools it reheats: that hour
    // it adds no cooling, never a negative that cancels the coil's load. So
    // the block is the coil plus each zone's cooling, as the 8760 counts it.
    const zoneOf = { perimeter: {} as Partial<Record<TermId, number[]>>, core: {} as Partial<Record<TermId, number[]>>, coil: {} as Partial<Record<TermId, number[]>> };
    const add = (into: Partial<Record<TermId, number[]>>, id: TermId, load: readonly number[]) => {
      const row = (into[id] ??= new Array<number>(24).fill(0));
      load.forEach((v, h) => (row[h]! += v));
    };
    for (const g of gains) {
      const conv = g.q.map((q) => (1 - g.radiant) * q);
      if (g.id === 'outdoor-air') {
        add(zoneOf.coil, g.id, conv);
        continue;
      }
      const core = g.zone === 'shared' ? coreShare : 0;
      const outer = periodic(g.q.map((q) => (1 - core) * g.radiant * q), g.rtf === 'solar' ? rtf.solar : rtf.nonsolar);
      add(zoneOf.perimeter, g.id, conv.map((v, h) => (1 - core) * v + outer[h]!));
      if (core > 0) {
        const inner = periodic(g.q.map((q) => core * g.radiant * q), interior);
        add(zoneOf.core, g.id, conv.map((v, h) => core * v + inner[h]!));
      }
    }
    const zoneSum = (z: Partial<Record<TermId, number[]>>, h: number) => Object.values(z).reduce((a, c) => a + c![h]!, 0);
    const raw = {
      perimeter: Array.from({ length: 24 }, (_, h) => zoneSum(zoneOf.perimeter, h)),
      core: Array.from({ length: 24 }, (_, h) => zoneSum(zoneOf.core, h)),
      coil: Array.from({ length: 24 }, (_, h) => zoneSum(zoneOf.coil, h)),
    };
    const cooling = { perimeter: raw.perimeter.map((v) => v > 0), core: raw.core.map((v) => v > 0) };
    const components: Partial<Record<TermId, number[]>> = {};
    for (const [zone, terms] of Object.entries(zoneOf) as [keyof typeof zoneOf, Partial<Record<TermId, number[]>>][]) {
      for (const [id, load] of Object.entries(terms) as [TermId, number[]][]) {
        add(components, id, zone === 'coil' ? load : load.map((v, h) => (cooling[zone][h] ? v : 0)));
      }
    }
    const sensible = Array.from({ length: 24 }, (_, h) => Object.values(components).reduce((a, c) => a + c![h]!, 0));
    const latent = hours.map((x, h) => Math.max(0, x.peopleLatent * gfa + latentFactor * (infiltration + oa[h]!) * (wOut - wIn)));
    const total = sensible.map((v, h) => Math.max(0, v) + latent[h]!);
    const peak = Math.max(...total);
    return { month: c.month, condition: c, sensible, latent, total, components, zones: raw, peak, peakHour: total.indexOf(peak) };
  });

  const worst = months.reduce((a, b) => (b.peak > a.peak ? b : a));
  return { months, worst, tablesSource: tables.source, ctsSource };
}
