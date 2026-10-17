/**
 * Domestic hot water, hourly (PLAN §5): annual intensity × the type's daily
 * draw profile, scaled day by day by (supply − mains) ÷ the year's mean of
 * that difference — so the annual total is exactly the intensity's, and the
 * winter days, with colder mains water, carry more of it.
 *
 * Mains temperature: Burch and Christensen (NREL, 2007), "Towards Development
 * of an Algorithm for Mains Water Temperature" — the correlation the DOE
 * Building America benchmark and EnergyPlus's Site:WaterMainsTemperature
 * (Correlation) use. Published in °F; converted here, once.
 *
 * Never folded into space heating: its own column, its own peak.
 */
import { HOURS_PER_YEAR, MONTH_DAYS, MONTH_START_DAY } from '@peasestudio/weather';

import type { TypeParams } from '../model/types.ts';

const toF = (c: number) => (c * 9) / 5 + 32;
const toC = (f: number) => ((f - 32) * 5) / 9;

/** Daily mains temperature, °C, for days 1–365, from the year's air temperatures. */
export function mainsTemperatures(dryBulbC: readonly number[]): number[] {
  const monthly = MONTH_DAYS.map((days, m) => {
    let sum = 0;
    for (let h = MONTH_START_DAY[m]! * 24; h < (MONTH_START_DAY[m]! + days) * 24; h++) sum += dryBulbC[h]!;
    return toF(sum / (days * 24));
  });
  const tAvg = toF(dryBulbC.reduce((a, b) => a + b, 0) / dryBulbC.length);
  const dTmax = Math.max(...monthly) - Math.min(...monthly);
  const ratio = 0.4 + 0.01 * (tAvg - 44);
  const lag = 35 - 1.0 * (tAvg - 44);
  const out: number[] = [];
  for (let day = 1; day <= 365; day++) {
    const angle = (0.986 * (day - 15 - lag) - 90) * (Math.PI / 180);
    out.push(toC(tAvg + 6 + ratio * (dTmax / 2) * Math.sin(angle)));
  }
  return out;
}

/**
 * W, hourly, for the whole mix: each type's share of the floor × its
 * intensity × its own draw profile, then the day's mains scaling.
 */
export function dhwLoads(mix: readonly TypeParams[], gfa: number, supplyC: number, dryBulbC: readonly number[]): Float64Array {
  const mains = mainsTemperatures(dryBulbC);
  const lift = mains.map((t) => Math.max(0, supplyC - t));
  const meanLift = lift.reduce((a, b) => a + b, 0) / lift.length;
  const scale = lift.map((l) => (meanLift > 0 ? l / meanLift : 1));

  // One day's W per hour, before scaling, summed over the mix.
  const day = new Array<number>(24).fill(0);
  for (const t of mix) {
    const profileSum = t.dhw.profile.reduce((a, b) => a + b, 0);
    if (!(profileSum > 0)) continue;
    const whPerDay = (t.dhw.annualKWhPerM2 * 1000 * t.share * gfa) / 365;
    for (let h = 0; h < 24; h++) day[h]! += (whPerDay * t.dhw.profile[h]!) / profileSum;
  }

  const out = new Float64Array(HOURS_PER_YEAR);
  for (let i = 0; i < HOURS_PER_YEAR; i++) out[i] = day[i % 24]! * scale[Math.floor(i / 24)]!;
  return out;
}
