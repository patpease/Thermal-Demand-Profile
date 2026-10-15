/**
 * One zone of ISO 13790:2008's simple hourly method (Annex C): the 5R1C
 * network — air, surface and mass nodes; ventilation, window, opaque and the
 * two internal conductances — stepped by Crank–Nicolson, with ideal loads.
 *
 * Constants are the standard's: h_is = 3.45 W/m²K, h_ms = 9.1 W/m²K,
 * Λ_at = 4.5 (A_t = 4.5 A_f), and Table 12's construction classes.
 * Equation numbers are deliberately not quoted (they differ between ISO 13790
 * and its ISO 52016-1 successor); the names are the standard's.
 */
import type { MassClass } from '../model/types.ts';

export const H_IS = 3.45;
export const H_MS = 9.1;
export const LAMBDA_AT = 4.5;

/** ISO 13790:2008 Table 12, per m² of floor: A_m (m²) and C_m (J/K). */
export const MASS_CLASSES: Readonly<Record<MassClass, { readonly am: number; readonly cm: number }>> = {
  'very-light': { am: 2.5, cm: 80_000 },
  light: { am: 2.5, cm: 110_000 },
  medium: { am: 2.5, cm: 165_000 },
  heavy: { am: 3.0, cm: 260_000 },
  'very-heavy': { am: 3.5, cm: 370_000 },
};

/** A conductance never quite zero: the network divides by H_ve. */
const TINY = 1e-6;

export interface ZoneConstants {
  /** m². */
  readonly af: number;
  /** J/K. */
  readonly cm: number;
  /** W/K. */
  readonly htrMs: number;
  readonly htrIs: number;
  /** Opaque elements, outdoor to mass. */
  readonly htrEm: number;
  /** m², A_t. */
  readonly at: number;
  readonly am: number;
}

/** Zone constants from floor area, mass class and the opaque conductance H_op. */
export function zoneConstants(af: number, mass: MassClass, hOp: number): ZoneConstants {
  const { am: amPerM2, cm: cmPerM2 } = MASS_CLASSES[mass];
  const am = amPerM2 * af;
  const at = LAMBDA_AT * af;
  const htrMs = H_MS * am;
  // H_tr,em = 1/(1/H_op − 1/H_tr,ms): the opaque path minus the mass-surface
  // film already in the network. H_op ≥ H_tr,ms would be a negative
  // resistance; it cannot happen with real U-values (H_ms ≈ 23 W/K per m² of
  // floor) and is held just below if it does.
  const htrEm = hOp > 0 ? 1 / (1 / Math.min(hOp, 0.99 * htrMs) - 1 / htrMs) : 0;
  return { af, cm: cmPerM2 * af, htrMs, htrIs: H_IS * at, htrEm, at, am };
}

/** What drives a zone for one hour. */
export interface HourDrive {
  /** Outdoor temperature on the window path, °C. */
  readonly thetaE: number;
  /**
   * The opaque path's driving temperature, °C: the conductance-weighted mean
   * of each opaque element's own — sol-air for walls and roof, the ground
   * temperature for the slab. ISO 13790 drives every opaque element from θ_e;
   * this lets one network carry the sol-air the RTS days use and a ground
   * that is not the air.
   */
  readonly thetaOp: number;
  /** Supply temperature of the ventilation path, °C. */
  readonly thetaSup: number;
  /** W/K. */
  readonly hVe: number;
  readonly hTrW: number;
  /** Gains to air, surface and mass nodes, W, already split. */
  readonly phiIa: number;
  readonly phiSt: number;
  readonly phiM: number;
}

export interface NodeTemperatures {
  readonly thetaAir: number;
  readonly thetaS: number;
  /** Mass temperature at the END of the hour. */
  readonly thetaMEnd: number;
  /** Mean mass temperature over the hour. */
  readonly thetaM: number;
}

/**
 * Split internal and solar gains onto the three nodes: half the internal gain
 * to air, the rest to mass and surface by area (ISO 13790 Annex C).
 */
export function splitGains(z: ZoneConstants, hTrW: number, phiInt: number, phiSol: number, phiAirDirect: number) {
  const radiant = 0.5 * phiInt + phiSol;
  const toMass = z.am / z.at;
  const toSurface = Math.max(0, 1 - toMass - hTrW / (H_MS * z.at));
  return { phiIa: 0.5 * phiInt + phiAirDirect, phiM: toMass * radiant, phiSt: toSurface * radiant };
}

/** The network for one hour, given the HVAC heat delivered to the air node. */
export function solveHour(z: ZoneConstants, d: HourDrive, thetaMPrev: number, phiHc: number): NodeTemperatures {
  const hVe = Math.max(d.hVe, TINY);
  const phiIa = d.phiIa + phiHc;
  const h1 = 1 / (1 / hVe + 1 / z.htrIs);
  const h2 = h1 + d.hTrW;
  const h3 = 1 / (1 / h2 + 1 / z.htrMs);
  const phiMtot = d.phiM + z.htrEm * d.thetaOp + (h3 * (d.phiSt + d.hTrW * d.thetaE + h1 * (phiIa / hVe + d.thetaSup))) / h2;
  const c = z.cm / 3600;
  const thetaMEnd = (thetaMPrev * (c - 0.5 * (h3 + z.htrEm)) + phiMtot) / (c + 0.5 * (h3 + z.htrEm));
  const thetaM = 0.5 * (thetaMEnd + thetaMPrev);
  const thetaS = (z.htrMs * thetaM + d.phiSt + d.hTrW * d.thetaE + h1 * (d.thetaSup + phiIa / hVe)) / (z.htrMs + d.hTrW + h1);
  const thetaAir = (z.htrIs * thetaS + hVe * d.thetaSup + phiIa) / (z.htrIs + hVe);
  return { thetaAir, thetaS, thetaMEnd, thetaM };
}

export interface IdealResult extends NodeTemperatures {
  /** W: positive heating, negative cooling, zero floating. */
  readonly phiHc: number;
}

/**
 * Ideal loads: zero while the air floats inside [heat, cool], and otherwise
 * exactly enough to hold the nearer setpoint. The network is linear in
 * Φ_HC, so two evaluations give the slope (ISO 13790 Annex C uses 10 W/m²).
 */
export function idealHour(z: ZoneConstants, d: HourDrive, thetaMPrev: number, heatSet: number, coolSet: number): IdealResult {
  const free = solveHour(z, d, thetaMPrev, 0);
  let target: number;
  if (free.thetaAir < heatSet) target = heatSet;
  else if (free.thetaAir > coolSet) target = coolSet;
  else return { ...free, phiHc: 0 };
  const probe = 10 * z.af;
  const ten = solveHour(z, d, thetaMPrev, probe);
  const phiHc = (probe * (target - free.thetaAir)) / (ten.thetaAir - free.thetaAir);
  return { ...solveHour(z, d, thetaMPrev, phiHc), phiHc };
}
