/**
 * Both design days from one input set (PLAN §5, rule 4): heating by ASHRAE's
 * steady state, cooling by RTS. These give the HEADLINE peaks; the 8760's
 * highest hour is the "coincident peak" beside them (rule 5). Nothing here
 * feeds the 8760, and nothing from the 8760 feeds this.
 */
import { standardPressure } from '@peasestudio/weather';
import type { DdyFile, EpwDesignConditions, WeatherYear } from '@peasestudio/weather';

import type { BuildingInput } from '../../model/types.ts';
import { blend } from '../blend.ts';
import { surfaces } from '../geometry.ts';
import { groundTemperature } from '../terms.ts';
import { resolveDesignConditions } from './conditions.ts';
import type { DesignConditions } from './conditions.ts';
import { designCooling } from './cooling.ts';
import type { CoolingDesign } from './cooling.ts';
import { designHeating } from './heating.ts';
import type { HeatingDesign } from './heating.ts';
import { RTS_TABLES } from './tables.ts';
import type { RtsTables } from './tables.ts';

export interface DesignDays {
  readonly conditions: DesignConditions;
  readonly heating: HeatingDesign;
  /** Null until the Ch. 18 tables are in (BACKLOG): said, never guessed. */
  readonly cooling: CoolingDesign | null;
  readonly coolingStatus: 'ok' | 'awaiting-tables';
}

export function designDays(
  input: BuildingInput,
  weather: WeatherYear,
  options: { ddy?: DdyFile | null; epw?: EpwDesignConditions | null; tables?: RtsTables | null } = {},
): DesignDays {
  const s = surfaces(input.geometry);
  const conditions = resolveDesignConditions(weather, options);
  const densityRatio = standardPressure(weather.site.elevation) / 101325;
  // Design outdoor air: the most the HVAC schedules ever call for.
  const blended = blend(input.mix, weather.firstWeekday);
  const designOutdoorAir = Math.max(...blended.outdoorAir) * input.geometry.gfa;
  // R12: the supply at the same hour, so the recirculated part is the design hour's.
  const at = blended.outdoorAir.indexOf(Math.max(...blended.outdoorAir));
  const designSupplyAir = blended.supplyAir[at]! * input.geometry.gfa;
  const heating = designHeating(input, s, conditions, { designOutdoorAir, designSupplyAir, groundC: groundTemperature(weather.dryBulbC).value, densityRatio });
  const tables = options.tables === undefined ? RTS_TABLES : options.tables;
  const cooling = tables ? designCooling(input, s, weather.site, conditions, tables, { densityRatio }) : null;
  return { conditions, heating, cooling, coolingStatus: cooling ? 'ok' : 'awaiting-tables' };
}
