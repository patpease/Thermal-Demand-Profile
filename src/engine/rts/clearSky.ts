/**
 * The ASHRAE clear-sky model and the design-day temperature profile,
 * ASHRAE Handbook—Fundamentals (2017), Ch. 14.
 *
 *   E0 = 1367 [1 + 0.033 cos(360°(n − 3)/365)]       extraterrestrial normal
 *   m  = 1 / [sin β + 0.50572 (6.07995 + β)^−1.6364]  air mass (β in degrees)
 *   ab = 1.454 − 0.406 τb − 0.268 τd + 0.021 τb τd
 *   ad = 0.507 + 0.205 τb − 0.080 τd − 0.190 τb τd
 *   Eb = E0 exp(−τb m^ab)      Ed = E0 exp(−τd m^ad)
 *
 * τb and τd come from a DDY when one is given (it carries them for every
 * cooling day); otherwise `fitTaus` fits them to the clearest days of the
 * weather year, and the result is labelled derived.
 */
import { MONTH_DAYS, MONTH_START_DAY } from '@peasestudio/weather';
import type { WeatherYear } from '@peasestudio/weather';

import { sunPosition } from '../solar.ts';

export const SOLAR_CONSTANT = 1367;

export function extraterrestrial(n: number): number {
  return SOLAR_CONSTANT * (1 + 0.033 * Math.cos(((360 * (n - 3)) / 365) * (Math.PI / 180)));
}

export function airMass(altitudeRad: number): number {
  const deg = (altitudeRad * 180) / Math.PI;
  return 1 / (Math.sin(altitudeRad) + 0.50572 * (6.07995 + deg) ** -1.6364);
}

export interface Taus {
  readonly taub: number;
  readonly taud: number;
}

/** Clear-sky beam normal and diffuse horizontal, W/m²; zero with the sun down. */
export function clearSky(n: number, altitudeRad: number, t: Taus): { dni: number; dhi: number } {
  if (altitudeRad <= 0) return { dni: 0, dhi: 0 };
  const m = airMass(altitudeRad);
  const e0 = extraterrestrial(n);
  const ab = 1.454 - 0.406 * t.taub - 0.268 * t.taud + 0.021 * t.taub * t.taud;
  const ad = 0.507 + 0.205 * t.taub - 0.08 * t.taud - 0.19 * t.taub * t.taud;
  return { dni: e0 * Math.exp(-t.taub * m ** ab), dhi: e0 * Math.exp(-t.taud * m ** ad) };
}

/**
 * Fraction of the daily range below the day's maximum, hour by hour
 * (ASHRAE Fundamentals Ch. 14, "Fraction of daily temperature range").
 * Entry i is the hour ending i + 1, which is index i of a year (year.ts).
 */
export const DAILY_RANGE_FRACTION = Object.freeze([
  0.88, 0.92, 0.95, 0.98, 1.0, 0.98, 0.91, 0.74, 0.55, 0.38, 0.23, 0.13, 0.05, 0.0, 0.0, 0.06, 0.14, 0.24, 0.39, 0.5, 0.59, 0.68, 0.75, 0.82,
]);

/** The design day's 24 dry bulbs, °C: t = t_max − f·range. */
export function designDryBulbs(max: number, range: number): number[] {
  return DAILY_RANGE_FRACTION.map((f) => max - f * range);
}

/**
 * τb, τd for one month, fitted to the year's clearest days: the five days
 * with the highest daily GHI against extraterrestrial on the horizontal,
 * then a grid search for the pair that best reproduces their hourly DNI and
 * DHI (least squares). The ASHRAE published taus are fitted to clear-sky
 * days by the same idea; this is labelled derived, not ASHRAE's.
 */
export function fitTaus(w: WeatherYear, month: number): Taus {
  const first = MONTH_START_DAY[month - 1]!;
  const days = MONTH_DAYS[month - 1]!;
  const clarity: { day: number; k: number }[] = [];
  for (let d = first; d < first + days; d++) {
    let ghi = 0;
    let ext = 0;
    for (let h = 0; h < 24; h++) {
      const sun = sunPosition(d + 1, h + 0.5, w.site.latitude, w.site.longitude, w.site.standardOffsetHours);
      if (sun.up <= 0) continue;
      ghi += w.ghiWm2[d * 24 + h]!;
      ext += extraterrestrial(d + 1) * sun.up;
    }
    clarity.push({ day: d, k: ext > 0 ? ghi / ext : 0 });
  }
  clarity.sort((a, b) => b.k - a.k);
  const clearest = clarity.slice(0, 5).map((c) => c.day);

  const samples: { n: number; alt: number; dni: number; dhi: number }[] = [];
  for (const d of clearest) {
    for (let h = 0; h < 24; h++) {
      const sun = sunPosition(d + 1, h + 0.5, w.site.latitude, w.site.longitude, w.site.standardOffsetHours);
      if (sun.altitude < (10 * Math.PI) / 180) continue; // low sun is where both models are worst
      samples.push({ n: d + 1, alt: sun.altitude, dni: w.dniWm2[d * 24 + h]!, dhi: w.dhiWm2[d * 24 + h]! });
    }
  }
  const error = (taub: number, taud: number) => {
    let err = 0;
    for (const s of samples) {
      const c = clearSky(s.n, s.alt, { taub, taud });
      err += (c.dni - s.dni) ** 2 + (c.dhi - s.dhi) ** 2;
    }
    return err;
  };
  // Coarse to fine: a 0.05 × 0.1 grid over the physical range, then two
  // refinements around the best point, each a tenth of the last step.
  let best = { taub: 0.4, taud: 2.3, err: Infinity };
  let span = { b: [0.2, 1.2], d: [1.2, 3.5], sb: 0.05, sd: 0.1 };
  for (let pass = 0; pass < 3; pass++) {
    for (let taub = span.b[0]!; taub <= span.b[1]! + 1e-9; taub += span.sb) {
      for (let taud = span.d[0]!; taud <= span.d[1]! + 1e-9; taud += span.sd) {
        const err = error(taub, taud);
        if (err < best.err) best = { taub, taud, err };
      }
    }
    span = { b: [best.taub - span.sb, best.taub + span.sb], d: [best.taud - span.sd, best.taud + span.sd], sb: span.sb / 10, sd: span.sd / 10 };
  }
  return { taub: Number(best.taub.toFixed(3)), taud: Number(best.taud.toFixed(3)) };
}
