/**
 * Conduction time series from an assembly's layers — the quantity ASHRAE
 * Fundamentals Ch. 18 tabulates, generated the way it is defined there:
 *
 *   periodic response factors Y_j: the heat flux into the room at hour j,
 *   inside air held at 0, from a 24-hour-periodic train of unit TRIANGULAR
 *   pulses of outside (sol-air) temperature, one centred on each hour 0;
 *   CTS c_j = Y_j / U, which sums to 1 because 24 pulses add to a steady 1 K.
 *
 * Two independent ways to the same numbers, so each checks the other:
 *
 *   `ctsHarmonic`  frequency domain. Each layer's exact 2-port matrix at
 *                  angular frequency ω (the ISO 13786 / transfer-matrix
 *                  method), multiplied through the assembly; the pulse train's
 *                  Fourier series, sinc²-weighted, through the transfer; back
 *                  to hours. Exact but for truncating the series.
 *   `ctsFiniteDifference`  time domain. The same layers as a finite-volume
 *                  RC network, stepped implicitly at 60 s through the pulse
 *                  train until periodic. Exact but for the grid.
 *
 * The primary is the harmonic method; tests/cts.test.ts holds the two within
 * half a percentage point at every hour.
 */
import type { Assembly } from '../../model/constructions.ts';
import { assemblyU } from '../../model/constructions.ts';

// ------------------------------------------------------------ complex maths

type C = readonly [number, number];
const add = (a: C, b: C): C => [a[0] + b[0], a[1] + b[1]];
const mul = (a: C, b: C): C => [a[0] * b[0] - a[1] * b[1], a[0] * b[1] + a[1] * b[0]];
const div = (a: C, b: C): C => {
  const d = b[0] * b[0] + b[1] * b[1];
  return [(a[0] * b[0] + a[1] * b[1]) / d, (a[1] * b[0] - a[0] * b[1]) / d];
};
const scale = (a: C, k: number): C => [a[0] * k, a[1] * k];
const cosh = (z: C): C => [Math.cosh(z[0]) * Math.cos(z[1]), Math.sinh(z[0]) * Math.sin(z[1])];
const sinh = (z: C): C => [Math.sinh(z[0]) * Math.cos(z[1]), Math.cosh(z[0]) * Math.sin(z[1])];

type M = readonly [C, C, C, C]; // [m11, m12, m21, m22]
const mmul = (a: M, b: M): M => [
  add(mul(a[0], b[0]), mul(a[1], b[2])),
  add(mul(a[0], b[1]), mul(a[1], b[3])),
  add(mul(a[2], b[0]), mul(a[3], b[2])),
  add(mul(a[2], b[1]), mul(a[3], b[3])),
];

/**
 * The assembly's 2-port matrix from the inside air to the outside air at
 * angular frequency ω (rad/s): [θ_out; q_out] = M [θ_in; q_in], q positive
 * outward. A layer: T'' = γ²T with γ = √(iωρc/λ), so
 *   M = [[cosh γd, −sinh γd/(λγ)], [−λγ sinh γd, cosh γd]];
 * a resistance R: [[1, −R], [0, 1]].
 */
function assemblyMatrix(a: Assembly, omega: number): M {
  const resistance = (r: number): M => [[1, 0], [-r, 0], [0, 0], [1, 0]];
  let m: M = resistance(a.rInside);
  for (const layer of [...a.layers].reverse()) {
    let lm: M;
    if (layer.resistance !== undefined || omega === 0) {
      lm = resistance(layer.resistance ?? layer.thickness / layer.conductivity);
    } else {
      // γ = √(ωρc/λ) · √i = k(1 + i)/√2 · ... with √i = (1 + i)/√2.
      const k = Math.sqrt((omega * layer.density * layer.specificHeat) / layer.conductivity);
      const gamma: C = [k / Math.SQRT2, k / Math.SQRT2];
      const gd = scale(gamma, layer.thickness);
      const lg = scale(gamma, layer.conductivity);
      lm = [cosh(gd), scale(div(sinh(gd), lg), -1), scale(mul(lg, sinh(gd)), -1), cosh(gd)];
    }
    m = mmul(lm, m);
  }
  return mmul(resistance(a.rOutside), m);
}

/**
 * Heat flux into the room per kelvin of outside temperature at ω, W/m²K:
 * with θ_in = 0, θ_out = m12·q_in, and the flux INTO the room is −q_in.
 */
export function transfer(a: Assembly, omega: number): C {
  return scale(div([1, 0], assemblyMatrix(a, omega)[1]), -1);
}

const HOUR = 3600;

/** Periodic response factors, W/m²K, by the harmonic method. */
export function responseFactorsHarmonic(a: Assembly, harmonics = 4000): number[] {
  const out: number[] = [];
  const w1 = (2 * Math.PI) / (24 * HOUR);
  const terms: { k: number; h: C }[] = [];
  for (let k = 1; k <= harmonics; k++) {
    const x = (Math.PI * k) / 24; // ω_k · (1 h) / 2
    const sinc2 = (Math.sin(x) / x) ** 2;
    terms.push({ k, h: scale(transfer(a, k * w1), sinc2 / 24) });
  }
  const u = assemblyU(a);
  for (let j = 0; j < 24; j++) {
    let v = u / 24; // the k = 0 term: the pulse train's mean through U
    for (const { k, h } of terms) {
      const phase = (2 * Math.PI * k * j) / 24;
      v += 2 * (h[0] * Math.cos(phase) - h[1] * Math.sin(phase));
    }
    out.push(v);
  }
  return out;
}

/** CTS, by the harmonic method: 24 fractions summing to 1. */
export function ctsHarmonic(a: Assembly): number[] {
  const u = assemblyU(a);
  return responseFactorsHarmonic(a).map((y) => y / u);
}

/**
 * The same CTS by finite volumes: layers cut into slices no thicker than
 * `maxSlice`, each slice a node with its own capacitance, resistances between
 * centres, the films at the ends; implicit Euler at `dt` seconds through the
 * periodic pulse train, from the steady profile of the train's mean, until
 * two successive days agree.
 */
export function ctsFiniteDifference(a: Assembly, options: { maxSlice?: number; dt?: number } = {}): number[] {
  const maxSlice = options.maxSlice ?? 0.004;
  const dt = options.dt ?? 60;
  // Nodes and the resistance from each node to the next (outside first).
  const caps: number[] = [];
  const res: number[] = [a.rOutside]; // outside air → first node
  for (const layer of a.layers) {
    if (layer.resistance !== undefined) {
      res[res.length - 1]! += layer.resistance;
      continue;
    }
    const n = Math.max(1, Math.ceil(layer.thickness / maxSlice));
    const dx = layer.thickness / n;
    const r = dx / layer.conductivity;
    for (let i = 0; i < n; i++) {
      res[res.length - 1]! += r / 2;
      caps.push(layer.density * layer.specificHeat * dx);
      res.push(r / 2);
    }
  }
  res[res.length - 1]! += a.rInside; // last node → inside air
  const n = caps.length;
  const u = assemblyU(a);

  // Steady profile for the train's mean, 1/24 K outside, 0 inside.
  const mean = 1 / 24;
  const total = res.reduce((s, r) => s + r, 0);
  const T = new Float64Array(n);
  let acc = 0;
  for (let i = 0; i < n; i++) {
    acc += res[i]!;
    T[i] = mean * (1 - acc / total);
  }

  const outside = (t: number) => {
    const h = ((t / HOUR) % 24 + 24) % 24;
    const d = Math.min(h, 24 - h);
    return Math.max(0, 1 - d);
  };

  // Tridiagonal implicit step: C/dt·(T' − T) = (T'_{i−1} − T'_i)/R_i + (T'_{i+1} − T'_i)/R_{i+1}.
  const lower = new Float64Array(n);
  const diag = new Float64Array(n);
  const upper = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    const gl = 1 / res[i]!;
    const gr = 1 / res[i + 1]!;
    lower[i] = -gl;
    upper[i] = -gr;
    diag[i] = caps[i]! / dt + gl + gr;
  }
  const cp = new Float64Array(n);
  const dp = new Float64Array(n);
  const step = (tNext: number) => {
    const rhs = new Float64Array(n);
    for (let i = 0; i < n; i++) rhs[i] = (caps[i]! / dt) * T[i]!;
    rhs[0]! += outside(tNext) / res[0]!;
    cp[0] = upper[0]! / diag[0]!;
    dp[0] = rhs[0]! / diag[0]!;
    for (let i = 1; i < n; i++) {
      const m = diag[i]! - lower[i]! * cp[i - 1]!;
      cp[i] = upper[i]! / m;
      dp[i] = (rhs[i]! - lower[i]! * dp[i - 1]!) / m;
    }
    T[n - 1] = dp[n - 1]!;
    for (let i = n - 2; i >= 0; i--) T[i] = dp[i]! - cp[i]! * T[i + 1]!;
  };

  const stepsPerHour = Math.round(HOUR / dt);
  let previous: number[] = [];
  for (let day = 0; day < 120; day++) {
    const fluxes: number[] = [];
    for (let h = 0; h < 24; h++) {
      if (h === 0) fluxes.push(T[n - 1]! / res[n]!);
      for (let k = 1; k <= stepsPerHour; k++) step((day * 24 + h) * HOUR + k * dt);
      if (h < 23) fluxes.push(T[n - 1]! / res[n]!);
    }
    if (previous.length && fluxes.every((f, j) => Math.abs(f - previous[j]!) < 1e-7 * u)) return fluxes.map((y) => y / u);
    previous = fluxes;
  }
  return previous.map((y) => y / u);
}

/**
 * ISO 13786's two numbers for the 24-hour harmonic: the decrement factor
 * |Y(ω₁)|/U and the time lag, h, by which the inside flux trails the outside
 * temperature. Reported beside each generated CTS as a check a reader can
 * compare with any published value.
 */
export function decrementAndLag(a: Assembly): { decrement: number; lagHours: number } {
  const h = transfer(a, (2 * Math.PI) / (24 * HOUR));
  const phase = Math.atan2(h[1], h[0]); // negative: the flux lags
  return { decrement: Math.hypot(h[0], h[1]) / assemblyU(a), lagHours: ((((-phase) / (2 * Math.PI)) * 24) % 24 + 24) % 24 };
}

/** The table form: rounded to 4 dp, any rounding-level negative set to 0, renormalised to sum to 1. */
export function tabulate(series: readonly number[]): number[] {
  const clipped = series.map((v) => Math.max(0, v));
  const sum = clipped.reduce((s, v) => s + v, 0);
  const rounded = clipped.map((v) => Math.round((v / sum) * 1e4) / 1e4);
  // Put the rounding remainder on the largest term so the table sums to 1 exactly.
  const remainder = 1 - rounded.reduce((s, v) => s + v, 0);
  const at = rounded.indexOf(Math.max(...rounded));
  rounded[at] = Math.round((rounded[at]! + remainder) * 1e4) / 1e4;
  return rounded;
}
