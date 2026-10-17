/**
 * The numbers the tiles and the summary table print (PLAN §7), from one run
 * and its design days. Canonical SI throughout; the UI converts.
 *
 * Headline peaks are the DESIGN-DAY values (rule 5); the 8760's highest hour
 * is the coincident peak, carried with its hour so the table can date it.
 * Equivalent full-load hours divide the annual load by the sizing peak — the
 * design-day value where there is one, the coincident one otherwise, and the
 * basis says which.
 */
import { HOURS_PER_YEAR } from '@peasestudio/weather';

import type { TypeParams } from '../model/types.ts';
import type { ClimateZone } from '../model/zones.ts';
import { suggestHrc } from './hrc.ts';
import type { HrcPoint } from './hrc.ts';
import type { Profile } from './run.ts';
import type { DesignDays } from './rts/designDays.ts';
import { stockCheck } from './stockCheck.ts';
import type { StockCheck } from './stockCheck.ts';

export interface Peak {
  /** W. */
  readonly value: number;
  /** Hour index of the year, or the hour of the design day. */
  readonly hour: number;
}

export interface SideMetrics {
  /** The sizing peak, W: design day, or coincident when no design day exists. */
  readonly peak: number;
  readonly peakBasis: 'design-day' | 'coincident';
  readonly designDay: Peak | null;
  readonly coincident: Peak;
  /** Wh/yr. */
  readonly annual: number;
  readonly hoursWithLoad: number;
  readonly equivalentFullLoadHours: number;
}

export interface Metrics {
  readonly gfa: number;
  readonly heating: SideMetrics;
  /** Total cooling, sensible + latent. */
  readonly cooling: SideMetrics;
  readonly coolingLatentAnnual: number;
  /** One peak for the year (rule 6). */
  readonly dhw: { readonly peak: Peak; readonly annual: number };
  readonly simultaneous: { readonly hours: number; readonly annual: number };
  readonly hrc: HrcPoint | null;
  /** Share of the annual thermal load that is heat (space + DHW) and cooling. */
  readonly loadBalance: { readonly heating: number; readonly cooling: number };
  readonly stock: StockCheck | null;
}

const ON = 1; // W: below this an hour is not "with load" (float dust)

function peakOf(series: ArrayLike<number>): Peak {
  let value = 0;
  let hour = 0;
  for (let i = 0; i < series.length; i++) if (series[i]! > value) ((value = series[i]!), (hour = i));
  return { value, hour };
}

function side(series: ArrayLike<number>, designDay: Peak | null): SideMetrics {
  let annual = 0;
  let hours = 0;
  for (let i = 0; i < HOURS_PER_YEAR; i++) {
    annual += series[i]!;
    if (series[i]! > ON) hours++;
  }
  const coincident = peakOf(series);
  const peak = designDay ? designDay.value : coincident.value;
  return {
    peak,
    peakBasis: designDay ? 'design-day' : 'coincident',
    designDay,
    coincident,
    annual,
    hoursWithLoad: hours,
    equivalentFullLoadHours: peak > 0 ? annual / peak : 0,
  };
}

export function metrics(profile: Profile, design: DesignDays, mix: readonly TypeParams[], gfa: number, zone: ClimateZone | null): Metrics {
  const heating = side(profile.heating, { value: design.heating.load, hour: 0 });
  const cooling = side(
    profile.coolingTotal,
    design.cooling ? { value: design.cooling.worst.peak, hour: design.cooling.worst.peakHour } : null,
  );
  const dhwAnnual = profile.dhw.reduce((a, b) => a + b, 0);
  const latent = profile.coolingLatent.reduce((a, b) => a + b, 0);
  let simHours = 0;
  let simAnnual = 0;
  for (let i = 0; i < HOURS_PER_YEAR; i++) {
    simAnnual += profile.simultaneous[i]!;
    if (profile.simultaneous[i]! > ON) simHours++;
  }
  const heat = heating.annual + dhwAnnual;
  const total = heat + cooling.annual;
  const sensibleAnnual = profile.coolingSensible.reduce((a, b) => a + b, 0);
  return {
    gfa,
    heating,
    cooling,
    coolingLatentAnnual: latent,
    dhw: { peak: peakOf(profile.dhw), annual: dhwAnnual },
    simultaneous: { hours: simHours, annual: simAnnual },
    hrc: suggestHrc(profile.simultaneous),
    loadBalance: { heating: total > 0 ? heat / total : 0, cooling: total > 0 ? cooling.annual / total : 0 },
    // The stock is sensible-only space loads (ComStock component loads).
    stock: zone ? stockCheck(mix, zone, { heating: heating.annual / 1000 / gfa, cooling: sensibleAnnual / 1000 / gfa }) : null,
  };
}
