/**
 * Thermal Network Studio's 1R1C, copied verbatim in substance from its
 * `src/loads/model.ts` (`spaceLoads`, commit 9f8de41) with the office
 * schedule family from `src/loads/schedules.ts` and the Medium/large office
 * archetype and its zone 5A calibration. Test-only: the golden case asks
 * whether this tool's 5R1C, collapsed to one node, reproduces it.
 *
 *     C·dT/dt = H·(T₀ − T) + G + Q      implicit Euler, hourly
 */
const OFFICE_OCC = [0, 0, 0, 0, 0, 0, 0.1, 0.2, 0.95, 0.95, 0.9757, 0.95, 0.5135, 0.95, 0.9757, 0.95, 0.95, 0.3, 0.1, 0.1, 0.1, 0.1, 0.05, 0.05];
const OFFICE_LIGHT = [0.05, 0.05, 0.05, 0.05, 0.05, 0.1, 0.1, 0.3, 0.9, 0.9, 0.9, 0.9, 0.9, 0.9, 0.9, 0.9, 0.9, 0.5, 0.3, 0.3, 0.2, 0.2, 0.1, 0.05];
const OFFICE_EQUIP = [0.4, 0.4, 0.4, 0.4, 0.4, 0.4, 0.4, 0.4, 0.9, 0.9, 0.9, 0.9, 0.8, 0.9, 0.9, 0.9, 0.9, 0.5, 0.4, 0.4, 0.4, 0.4, 0.4, 0.4];

function composite(parts: readonly (readonly [readonly number[], number])[]): number[] {
  const total = parts.reduce((sum, [, weight]) => sum + weight, 0);
  return Array.from({ length: 24 }, (_, h) => Number((parts.reduce((v, [p, w]) => v + p[h]! * w, 0) / total).toFixed(4)));
}

export const OFFICE = {
  gain: composite([[OFFICE_OCC, 4], [OFFICE_LIGHT, 7], [OFFICE_EQUIP, 8]]),
  hvac: Array.from({ length: 24 }, (_, h) => (h >= 6 && h < 19 ? 1 : 0)),
  envelopeUA: 0.5,
  infiltrationUA: 0.25,
  ventilationUA: 0.6,
  capacitance: 170e3,
  gainPeak: 19,
  solarAperture: 0.025,
  setpoints: { heatOccupied: 21, coolOccupied: 24, heatSetback: 15.6, coolSetback: 29.4 },
  /** CALIBRATION['office-large']['5A'], and the stock it was fitted to. */
  calibration: { loss: 3.114, gain: 2.817 },
  fitted: { heating: 123.5, cooling: 120.8 },
};

/** Per m² of floor, hourly: what drives the node, and the setpoints. */
export function officeDrive(temperature: readonly number[], ghi: readonly number[], firstWeekday: number) {
  const n = temperature.length;
  const H = new Float64Array(n);
  const G = new Float64Array(n);
  const heatSet = new Float64Array(n);
  const coolSet = new Float64Array(n);
  const o = OFFICE;
  for (let hour = 0; hour < n; hour++) {
    const h = hour % 24;
    const weekend = (firstWeekday + Math.floor(hour / 24)) % 7 >= 5;
    const occupied = weekend ? 0 : o.hvac[h]!;
    const gainFraction = weekend ? o.gain[3]! : o.gain[h]!;
    H[hour] = o.calibration.loss * (o.envelopeUA + o.infiltrationUA + o.ventilationUA * occupied);
    G[hour] = o.calibration.gain * (o.gainPeak * gainFraction + o.solarAperture * ghi[hour]!);
    heatSet[hour] = occupied > 0 ? o.setpoints.heatOccupied : o.setpoints.heatSetback;
    coolSet[hour] = occupied > 0 ? o.setpoints.coolOccupied : o.setpoints.coolSetback;
  }
  return { H, G, heatSet, coolSet };
}

export function spaceLoads1R1C(temperature: readonly number[], d: ReturnType<typeof officeDrive>) {
  const n = temperature.length;
  const C = OFFICE.capacitance;
  const heating = new Float64Array(n);
  const cooling = new Float64Array(n);
  let T = OFFICE.setpoints.heatOccupied;
  for (let step = -14 * 24; step < n; step++) {
    const hour = step < 0 ? n + step : step;
    const a = C / 3600 + d.H[hour]!;
    const b = (C / 3600) * T + d.H[hour]! * temperature[hour]! + d.G[hour]!;
    const free = b / a;
    let Q = 0;
    if (free < d.heatSet[hour]!) {
      Q = a * d.heatSet[hour]! - b;
      T = d.heatSet[hour]!;
    } else if (free > d.coolSet[hour]!) {
      Q = a * d.coolSet[hour]! - b;
      T = d.coolSet[hour]!;
    } else T = free;
    if (step >= 0) {
      if (Q > 0) heating[hour] = Q;
      else if (Q < 0) cooling[hour] = -Q;
    }
  }
  return { heating, cooling };
}
