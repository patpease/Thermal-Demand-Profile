/**
 * Which design conditions a run uses, and where each came from (PLAN §6):
 *
 *   heating 99.6%   DDY  >  EPW header (Handbook edition named)  >  derived
 *   cooling, monthly 0.4% DB, MCWB, daily range, τb/τd
 *                   DDY monthly days  >  derived from the year (τ fitted)
 *
 * The EPW header carries only the annual cooling condition, not the monthly
 * days RTS runs on, so for cooling it is passed over in favour of the year's
 * own monthly percentiles. Every value carries its basis so the Learn tab and
 * the CSV comment line can say which it is; "derived" is never called ASHRAE.
 */
import { deriveDesignConditions, standardPressure } from '@peasestudio/weather';
import type { DdyFile, EpwDesignConditions, WeatherYear } from '@peasestudio/weather';

import { fitTaus } from './clearSky.ts';
import type { Taus } from './clearSky.ts';

/** May–October (PLAN §5). */
export const COOLING_MONTHS = Object.freeze([5, 6, 7, 8, 9, 10]);

export interface CoolingDay {
  readonly month: number;
  /** °C. */
  readonly maxDryBulb: number;
  /** K. */
  readonly dailyRange: number;
  /** Mean coincident wet bulb at the maximum, °C. */
  readonly wetBulb: number;
  readonly taus: Taus;
  readonly basis: string;
  readonly tauBasis: string;
}

export interface DesignConditions {
  readonly heating: { readonly dryBulb: number; readonly basis: string };
  readonly cooling: readonly CoolingDay[];
  /** Pa, standard atmosphere at the site. */
  readonly pressurePa: number;
}

export function resolveDesignConditions(w: WeatherYear, options: { ddy?: DdyFile | null; epw?: EpwDesignConditions | null } = {}): DesignConditions {
  const derived = deriveDesignConditions([w]);
  const ddy = options.ddy ?? null;
  const epw = options.epw ?? null;

  const heating = ddy?.heating996
    ? { dryBulb: ddy.heating996.maxDryBulb, basis: `ASHRAE 99.6% heating dry bulb from the DDY (${ddy.heating996.name})` }
    : epw
      ? { dryBulb: epw.heating996, basis: `ASHRAE 99.6% heating dry bulb from the EPW header (${epw.source})` }
      : { dryBulb: derived.heating996, basis: `99.6% heating dry bulb ${derived.basis.charAt(0).toLowerCase()}${derived.basis.slice(1)}` };

  const cooling = COOLING_MONTHS.map((month): CoolingDay => {
    const day = ddy?.coolingMonthly['0.4']?.[month - 1] ?? null;
    if (day && day.wetBulb !== null) {
      const fromDdy = day.taub !== null && day.taud !== null;
      return {
        month,
        maxDryBulb: day.maxDryBulb,
        dailyRange: day.dailyRange,
        wetBulb: day.wetBulb,
        taus: fromDdy ? { taub: day.taub!, taud: day.taud! } : fitTaus(w, month),
        basis: `ASHRAE monthly 0.4% from the DDY (${day.name})`,
        tauBasis: fromDdy ? 'ASHRAE clear-sky optical depths from the DDY' : 'Fitted to the clearest days of the weather year (derived)',
      };
    }
    const m = derived.monthly04[month - 1]!;
    return {
      month,
      maxDryBulb: m.dryBulb,
      dailyRange: m.dailyRange,
      wetBulb: m.wetBulb,
      taus: fitTaus(w, month),
      basis: `Monthly 0.4% ${derived.basis.charAt(0).toLowerCase()}${derived.basis.slice(1)}`,
      tauBasis: 'Fitted to the clearest days of the weather year (derived)',
    };
  });

  return { heating, cooling, pressurePa: standardPressure(w.site.elevation) };
}
