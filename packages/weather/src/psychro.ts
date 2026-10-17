/**
 * Psychrometrics, sensible to latent: just what a weather year needs.
 *
 * Every equation is from ASHRAE Handbook—Fundamentals (2017), Chapter 1,
 * Psychrometrics: standard atmosphere, Hyland–Wexler saturation pressure,
 * humidity ratio, relative humidity, and thermodynamic wet bulb. Equation
 * numbers are deliberately not quoted — they move between editions; the
 * names do not. SI throughout: °C, Pa, kg/kg.
 *
 * In this package rather than the engine because a design condition carries a
 * MEAN COINCIDENT WET BULB, and deriving one from a weather year needs these.
 */

/** Ratio of the molecular masses of water vapour and dry air. */
const MOLAR_RATIO = 0.621945;

/** Standard atmospheric pressure at an elevation, Pa. */
export function standardPressure(elevationM: number): number {
  return 101325 * (1 - 2.25577e-5 * elevationM) ** 5.2559;
}

/**
 * Saturation pressure of water vapour, Pa (Hyland and Wexler: over ice from
 * −100 to 0 °C, over liquid water from 0 to 200 °C).
 */
export function saturationPressure(tC: number): number {
  const T = tC + 273.15;
  if (tC < 0) {
    return Math.exp(
      -5.6745359e3 / T + 6.3925247 - 9.677843e-3 * T + 6.2215701e-7 * T ** 2 + 2.0747825e-9 * T ** 3 - 9.484024e-13 * T ** 4 + 4.1635019 * Math.log(T),
    );
  }
  return Math.exp(-5.8002206e3 / T + 1.3914993 - 4.8640239e-2 * T + 4.1764768e-5 * T ** 2 - 1.4452093e-8 * T ** 3 + 6.5459673 * Math.log(T));
}

/** Humidity ratio from vapour pressure and total pressure, kg/kg. */
export function humidityRatioFromVapourPressure(pwPa: number, pPa: number): number {
  return (MOLAR_RATIO * pwPa) / (pPa - pwPa);
}

/** Humidity ratio from dry bulb and relative humidity, kg/kg. */
export function humidityRatioFromRh(tC: number, rhPct: number, pPa: number): number {
  return humidityRatioFromVapourPressure((rhPct / 100) * saturationPressure(tC), pPa);
}

/** Humidity ratio from dew point: the vapour pressure is saturation at the dew point. */
export function humidityRatioFromDewPoint(tdC: number, pPa: number): number {
  return humidityRatioFromVapourPressure(saturationPressure(tdC), pPa);
}

/** Relative humidity, %, from dry bulb and dew point. */
export function rhFromDewPoint(tC: number, tdC: number): number {
  return (100 * saturationPressure(tdC)) / saturationPressure(tC);
}

/** Dew point, °C, from dry bulb and relative humidity: Hyland–Wexler inverted by bisection. */
export function dewPointFromRh(tC: number, rhPct: number): number {
  const pw = (Math.max(rhPct, 0.01) / 100) * saturationPressure(tC);
  return bisect((t) => saturationPressure(t) - pw, -100, tC + 1e-9);
}

/**
 * Thermodynamic wet bulb, °C, from dry bulb and humidity ratio: the
 * Handbook's wet-bulb relation above freezing and its ice form below, solved
 * for t* by bisection below the dry bulb.
 */
export function wetBulb(tC: number, w: number, pPa: number): number {
  const residual = (ts: number) => {
    const ws = humidityRatioFromVapourPressure(saturationPressure(ts), pPa);
    const wAt =
      ts >= 0
        ? ((2501 - 2.326 * ts) * ws - 1.006 * (tC - ts)) / (2501 + 1.86 * tC - 4.186 * ts)
        : ((2830 - 0.24 * ts) * ws - 1.006 * (tC - ts)) / (2830 + 1.86 * tC - 2.1 * ts);
    return wAt - w;
  };
  return bisect(residual, -100, tC);
}

/**
 * Humidity ratio, kg/kg, from dry bulb and thermodynamic wet bulb — the same
 * Handbook relation `wetBulb` inverts, read forwards. A design condition's
 * mean coincident wet bulb becomes a humidity ratio here.
 */
export function humidityRatioFromWetBulb(tC: number, twbC: number, pPa: number): number {
  const ws = humidityRatioFromVapourPressure(saturationPressure(twbC), pPa);
  return twbC >= 0
    ? ((2501 - 2.326 * twbC) * ws - 1.006 * (tC - twbC)) / (2501 + 1.86 * tC - 4.186 * twbC)
    : ((2830 - 0.24 * twbC) * ws - 1.006 * (tC - twbC)) / (2830 + 1.86 * tC - 2.1 * twbC);
}

/** Root of a function increasing on [lo, hi], to 1e-6 K. */
function bisect(f: (x: number) => number, lo: number, hi: number): number {
  let a = lo;
  let b = hi;
  if (f(b) <= 0) return b;
  if (f(a) >= 0) return a;
  for (let i = 0; i < 60 && b - a > 1e-6; i++) {
    const m = (a + b) / 2;
    if (f(m) > 0) b = m;
    else a = m;
  }
  return (a + b) / 2;
}
