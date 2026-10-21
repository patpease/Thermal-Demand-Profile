/**
 * The type mix, hour by hour (D14): one envelope, and every use-dependent
 * quantity area-weighted — per HOUR, from each type's own schedules, never by
 * blending the schedules first. An office at 9 am beside a hotel at 9 am is
 * the sum of the two, not a 9 am of an imaginary average building.
 */
import { HOURS_PER_YEAR, weekdayOfHour } from '@peasestudio/weather';

import type { TypeParams } from '../model/types.ts';

/** Per m² of the WHOLE building, hourly. */
export interface BlendedHours {
  /** W/m². */
  readonly people: Float64Array;
  readonly peopleLatent: Float64Array;
  readonly lighting: Float64Array;
  /** Equipment that lands by floor share. */
  readonly equipment: Float64Array;
  /** Equipment that lands on the perimeter zones only (R11), still per m² of the WHOLE building. */
  readonly equipmentPerimeter: Float64Array;
  /** Outdoor air, m³/s per m². */
  readonly outdoorAir: Float64Array;
  /** Supply air to the zones, m³/s per m², never below the outdoor air (R12). */
  readonly supplyAir: Float64Array;
  /** °C, area-weighted setpoints. */
  readonly heatSet: Float64Array;
  readonly coolSet: Float64Array;
  /** Share of floor in occupied HVAC mode, 0–1. */
  readonly occupied: Float64Array;
}

export class MixError extends Error {}

/** 1–5 types, each a positive share, summing to 1 (PLAN §4). */
export function checkMix(mix: readonly TypeParams[]): void {
  if (mix.length < 1 || mix.length > 5) throw new MixError('The mix holds one to five building types.');
  if (mix.some((t) => !(t.share > 0))) throw new MixError('Every type in the mix needs a share above zero.');
  const total = mix.reduce((a, t) => a + t.share, 0);
  if (Math.abs(total - 1) > 1e-6) throw new MixError(`The mix adds to ${(total * 100).toFixed(1)}%, not 100%.`);
  for (const t of mix) {
    for (const p of [t.occupancy.schedule, t.lighting.schedule, t.equipment.schedule, t.control.hvac, t.dhw.profile]) {
      if (p.length !== 24 || p.some((v) => !(v >= 0 && v <= 1))) throw new MixError(`${t.label}: every daily profile is 24 fractions from 0 to 1.`);
    }
    if (!(t.ventilation.supplyPerArea >= 0)) throw new MixError(`${t.label}: the supply airflow must be zero or more.`);
    if (!(t.occupancy.areaPerPerson > 0)) throw new MixError(`${t.label}: floor area per person must be above zero.`);
    if (!(t.control.warmupHours >= 0 && t.control.warmupHours <= 12)) throw new MixError(`${t.label}: the morning warm-up is 0 to 12 hours.`);
    if (t.control.heatOccupied > t.control.coolOccupied || t.control.heatSetback > t.control.coolSetback) {
      throw new MixError(`${t.label}: the heating setpoint is above the cooling setpoint.`);
    }
  }
}

/**
 * The type's HVAC fraction for every hour of the year: its daily profile, or
 * 0 all day at a 'setback' weekend.
 */
export function hvacHours(t: TypeParams, firstWeekday: number): Float64Array {
  const n = HOURS_PER_YEAR;
  const out = new Float64Array(n);
  for (let i = 0; i < n; i++) out[i] = t.weekend === 'setback' && weekdayOfHour(i, firstWeekday) >= 5 ? 0 : t.control.hvac[i % 24]!;
  return out;
}

/**
 * Morning warm-up, 0–1 per hour of the year: the `warmupHours` before each
 * HVAC start (an hour on after an hour off) that are themselves off. The hour
 * just before the start counts first; a part hour takes its share. A start
 * before the warm-up's length wraps into the previous day (and hour 0 into
 * the year's last hours: the year is periodic, as simulate.ts's 14-day
 * settling run before 1 January already takes it). A day with no HVAC has
 * no start and so no warm-up.
 */
export function warmupHours(t: TypeParams, hvac: Float64Array): Float64Array {
  const n = hvac.length;
  const out = new Float64Array(n);
  const w = t.control.warmupHours;
  if (!(w > 0)) return out;
  const span = Math.ceil(w);
  for (let i = 0; i < n; i++) {
    if (!(hvac[i]! > 0) || hvac[(i - 1 + n) % n]! > 0) continue;
    for (let k = 1; k <= span; k++) {
      const j = (i - k + n) % n;
      if (hvac[j]! > 0) break;
      out[j] = Math.max(out[j]!, Math.min(1, w - (k - 1)));
    }
  }
  return out;
}

/**
 * At a 'setback' weekend a type runs all day at its own 03:00 value, with
 * HVAC in setback (Thermal Network Studio's stated simplification; PNNL
 * publishes weekend profiles, not imported yet — BACKLOG). Before each HVAC
 * start the warm-up hours take the occupied setpoints, with no outdoor air
 * and not counted as occupied (`warmupHours`).
 */
export function blend(mix: readonly TypeParams[], firstWeekday: number): BlendedHours {
  checkMix(mix);
  const n = HOURS_PER_YEAR;
  const out = {
    people: new Float64Array(n),
    peopleLatent: new Float64Array(n),
    lighting: new Float64Array(n),
    equipment: new Float64Array(n),
    equipmentPerimeter: new Float64Array(n),
    outdoorAir: new Float64Array(n),
    supplyAir: new Float64Array(n),
    heatSet: new Float64Array(n),
    coolSet: new Float64Array(n),
    occupied: new Float64Array(n),
  };
  for (const t of mix) {
    const s = t.share;
    const perPersonArea = 1 / t.occupancy.areaPerPerson;
    const hvacAt = hvacHours(t, firstWeekday);
    const warm = warmupHours(t, hvacAt);
    const c = t.control;
    const oaRate = t.ventilation.perPerson * perPersonArea + t.ventilation.perArea;
    // Supply below the outdoor air cannot carry it: the larger is taken. A
    // supply equal to it up to rounding IS it, so the default stays exact.
    const supplyRate = t.ventilation.supplyPerArea > oaRate * (1 + 1e-9) ? t.ventilation.supplyPerArea : oaRate;
    const equipment = t.equipment.placement === 'perimeter' ? out.equipmentPerimeter : out.equipment;
    for (let i = 0; i < n; i++) {
      const h = i % 24;
      const weekend = t.weekend === 'setback' && weekdayOfHour(i, firstWeekday) >= 5;
      const at = weekend ? 3 : h;
      const occ = t.occupancy.schedule[at]!;
      const hvac = hvacAt[i]!;
      const people = occ * perPersonArea;
      out.people[i]! += s * people * t.occupancy.sensiblePerPerson;
      out.peopleLatent[i]! += s * people * t.occupancy.latentPerPerson;
      out.lighting[i]! += s * t.lighting.density * t.lighting.schedule[at]!;
      equipment[i]! += s * t.equipment.density * t.equipment.schedule[at]!;
      // Design occupancy, not the hour's: outdoor air is set for the people the
      // space is designed for and runs on the HVAC schedule (no demand control).
      // Warm-up hours are off on that schedule, so their dampers stay closed.
      out.outdoorAir[i]! += s * hvac * oaRate;
      out.supplyAir[i]! += s * hvac * supplyRate;
      const wu = warm[i]!;
      out.heatSet[i]! += s * (hvac > 0 ? c.heatOccupied : c.heatSetback + wu * (c.heatOccupied - c.heatSetback));
      out.coolSet[i]! += s * (hvac > 0 ? c.coolOccupied : c.coolSetback + wu * (c.coolOccupied - c.coolSetback));
      out.occupied[i]! += s * hvac;
    }
  }
  return out;
}
