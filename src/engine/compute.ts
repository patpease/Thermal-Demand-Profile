/**
 * One whole computation — the 8760, the design days and the metrics — from
 * one resolved input and one weather year. The Web Worker runs this; the
 * Cloudflare Worker will run the same function (phase 08b, rule 13).
 */
import type { DdyFile, EpwDesignConditions, WeatherYear } from '@peasestudio/weather';

import type { BuildingInput } from '../model/types.ts';
import type { ClimateZone } from '../model/zones.ts';
import { metrics } from './metrics.ts';
import type { Metrics } from './metrics.ts';
import { run } from './run.ts';
import type { Profile } from './run.ts';
import { designDays } from './rts/designDays.ts';
import type { DesignDays } from './rts/designDays.ts';

export interface ComputeRequest {
  readonly input: BuildingInput;
  readonly weather: WeatherYear;
  readonly zone: ClimateZone | null;
  readonly ddy: DdyFile | null;
  readonly epw: EpwDesignConditions | null;
}

export interface ComputeResult {
  readonly profile: Profile;
  readonly design: DesignDays;
  readonly metrics: Metrics;
}

export function compute(r: ComputeRequest): ComputeResult {
  const profile = run(r.input, r.weather);
  const design = designDays(r.input, r.weather, { ddy: r.ddy, epw: r.epw });
  return { profile, design, metrics: metrics(profile, design, r.input.mix, r.input.geometry.gfa, r.zone) };
}
