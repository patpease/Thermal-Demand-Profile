/**
 * Sun position and irradiance on the building's surfaces — ONE implementation,
 * shared by the 8760 and (phase 03) the RTS design days (PLAN §5).
 *
 * Sun position: ASHRAE Handbook—Fundamentals (2021), Ch. 14 — the equation of
 * time, declination, apparent solar time and hour angle as given there
 * (checked against Ch. 18's worked example, `tests/rtsExample.test.ts`).
 * Surface irradiance (owner, 17 Oct 2026: the 2021 chapter's, for every
 * calculation):
 *   beam      DNI × cos θ (θ the incidence angle, sun above the horizon)
 *   diffuse   sky diffuse on a surface of tilt Σ,
 *             E_d [AI·R_b + (1 − AI)(1 + cos Σ)/2],
 *             AI = DNI/E_o the anisotropy index, R_b = cos θ / sin β;
 *             on a roof (Σ = 0, R_b = 1) this is DHI itself
 *   ground    GHI × ρ_g × (1 − cos Σ)/2 with ρ_g = 0.2 (Ch. 14); zero on a roof
 * sin β under R_b is held at 0.01745 (cos 89°), pvlib-python's `haydavies`
 * floor for the same model, so a sun on the horizon cannot divide by zero.
 *
 * Each hour is evaluated at its MIDPOINT (i + 0.5 h local standard time): the
 * irradiance in a weather year is the mean over the interval (year.ts).
 */
import type { Orientation } from '../model/types.ts';

const RAD = Math.PI / 180;

/** Ground reflectance, ASHRAE Fundamentals Ch. 14's typical value. */
export const GROUND_REFLECTANCE = 0.2;

/** Surface azimuths, degrees clockwise from north. */
export const AZIMUTH: Readonly<Record<Orientation, number>> = { N: 0, E: 90, S: 180, W: 270 };

/** Extraterrestrial normal irradiance, W/m² (Ch. 14): E_o = 1367 [1 + 0.033 cos(360°(n − 3)/365)]. */
export function extraterrestrial(n: number): number {
  return 1367 * (1 + 0.033 * Math.cos(((360 * (n - 3)) / 365) * RAD));
}

/** pvlib-python `haydavies`: the floor on sin β (cos of the zenith) under R_b. */
export const MIN_SIN_ALTITUDE = 0.01745;

export interface SunPosition {
  /** Solar altitude, radians; ≤ 0 below the horizon. */
  readonly altitude: number;
  /** Unit vector toward the sun: east, north, up. */
  readonly east: number;
  readonly north: number;
  readonly up: number;
  /** Extraterrestrial normal irradiance that day, W/m². */
  readonly extraterrestrial: number;
}

/**
 * Sun position for day of year n (1–365) at a local standard clock time.
 * `longitude` east-positive; `standardOffsetHours` local standard − UTC.
 */
export function sunPosition(n: number, clockHours: number, latitude: number, longitude: number, standardOffsetHours: number): SunPosition {
  const gamma = (360 * (n - 1)) / 365;
  const g = gamma * RAD;
  // Equation of time, minutes.
  const et = 2.2918 * (0.0075 + 0.1868 * Math.cos(g) - 3.2077 * Math.sin(g) - 1.4615 * Math.cos(2 * g) - 4.089 * Math.sin(2 * g));
  const declination = 23.45 * Math.sin(((360 * (n + 284)) / 365) * RAD) * RAD;
  // Apparent solar time: local standard meridian is 15° × the offset.
  const ast = clockHours + et / 60 + (longitude - 15 * standardOffsetHours) / 15;
  const h = 15 * (ast - 12) * RAD;
  const L = latitude * RAD;
  const up = Math.cos(L) * Math.cos(declination) * Math.cos(h) + Math.sin(L) * Math.sin(declination);
  return {
    altitude: Math.asin(Math.max(-1, Math.min(1, up))),
    up,
    extraterrestrial: extraterrestrial(n),
    east: -Math.cos(declination) * Math.sin(h),
    north: Math.sin(declination) * Math.cos(L) - Math.cos(declination) * Math.cos(h) * Math.sin(L),
  };
}

/** cos θ for a vertical surface facing `azimuth` degrees from north. */
export function cosIncidenceVertical(sun: SunPosition, azimuth: number): number {
  return sun.east * Math.sin(azimuth * RAD) + sun.north * Math.cos(azimuth * RAD);
}

/**
 * Sky diffuse on a vertical surface, W/m²: E_d [AI·R_b + (1 − AI)/2]
 * (2021 Ch. 14, as its Ch. 18 example uses it).
 */
export function skyDiffuseVertical(sun: SunPosition, cosTheta: number, dni: number, dhi: number): number {
  if (sun.up <= 0) return dhi * 0.5;
  const ai = Math.min(1, Math.max(0, dni / sun.extraterrestrial));
  const rb = Math.max(0, cosTheta) / Math.max(sun.up, MIN_SIN_ALTITUDE);
  return dhi * (ai * rb + (1 - ai) * 0.5);
}

export interface SurfaceIrradiance {
  readonly beam: number;
  /** Sky diffuse plus ground-reflected. */
  readonly diffuse: number;
  readonly cosTheta: number;
}

/** W/m² on a vertical surface. */
export function verticalIrradiance(sun: SunPosition, azimuth: number, dni: number, dhi: number, ghi: number): SurfaceIrradiance {
  const c = cosIncidenceVertical(sun, azimuth);
  const beam = sun.up > 0 ? dni * Math.max(0, c) : 0;
  const diffuse = skyDiffuseVertical(sun, c, dni, dhi) + ghi * GROUND_REFLECTANCE * 0.5;
  return { beam, diffuse, cosTheta: c };
}

/** W/m² on a horizontal roof. */
export function horizontalIrradiance(sun: SunPosition, dni: number, dhi: number): SurfaceIrradiance {
  return { beam: sun.up > 0 ? dni * sun.up : 0, diffuse: dhi, cosTheta: sun.up };
}

/**
 * Glazing: the share of incident sun that becomes heat in the room.
 *
 * INTERIM (BACKLOG): ISO 13790:2008 §11.4.2's F_w = 0.9 — the ratio of the
 * time-averaged transmittance for diffuse-and-beam sun to the value at normal
 * incidence — applied to the normal SHGC for beam and diffuse alike. The
 * ASHRAE Fundamentals Ch. 15 angular SHGC(θ) and hemispherical SHGC_D replace
 * it here, in this one function, when those tables are supplied, and the RTS
 * design days will call the same function.
 */
export const ISO_13790_F_W = 0.9;

export function windowSolar(irradiance: SurfaceIrradiance, shgc: number): number {
  return shgc * ISO_13790_F_W * (irradiance.beam + irradiance.diffuse);
}

/**
 * Sol-air: absorbed sun on an opaque surface, as a temperature excess over
 * the air (ASHRAE Fundamentals Ch. 18): t_e − t_o = (α/h_o)·E − ε·ΔR/h_o.
 */
export const SOL_AIR = {
  /** α/h_o, m²K/W. */
  alphaOverHo: { light: 0.026, dark: 0.052 },
  /** ε·ΔR/h_o, K: 3.9 K for a horizontal surface, zero for a vertical one. */
  longwaveHorizontal: 3.9,
  longwaveVertical: 0,
} as const;
