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
  readonly equipment: Float64Array;
  /** Outdoor air, m³/s per m². */
  readonly outdoorAir: Float64Array;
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
    if (!(t.occupancy.areaPerPerson > 0)) throw new MixError(`${t.label}: floor area per person must be above zero.`);
    if (t.control.heatOccupied > t.control.coolOccupied || t.control.heatSetback > t.control.coolSetback) {
      throw new MixError(`${t.label}: the heating setpoint is above the cooling setpoint.`);
    }
  }
}

/**
 * At a 'setback' weekend a type runs all day at its own 03:00 value, with
 * HVAC in setback (Thermal Network Studio's stated simplification; PNNL
 * publishes weekend profiles, not imported yet — BACKLOG).
 */
export function blend(mix: readonly TypeParams[], firstWeekday: number): BlendedHours {
  checkMix(mix);
  const n = HOURS_PER_YEAR;
  const out = {
    people: new Float64Array(n),
    peopleLatent: new Float64Array(n),
    lighting: new Float64Array(n),
    equipment: new Float64Array(n),
    outdoorAir: new Float64Array(n),
    heatSet: new Float64Array(n),
    coolSet: new Float64Array(n),
    occupied: new Float64Array(n),
  };
  for (const t of mix) {
    const s = t.share;
    const perPersonArea = 1 / t.occupancy.areaPerPerson;
    for (let i = 0; i < n; i++) {
      const h = i % 24;
      const weekend = t.weekend === 'setback' && weekdayOfHour(i, firstWeekday) >= 5;
      const at = weekend ? 3 : h;
      const occ = t.occupancy.schedule[at]!;
      const hvac = weekend ? 0 : t.control.hvac[h]!;
      const people = occ * perPersonArea;
      out.people[i]! += s * people * t.occupancy.sensiblePerPerson;
      out.peopleLatent[i]! += s * people * t.occupancy.latentPerPerson;
      out.lighting[i]! += s * t.lighting.density * t.lighting.schedule[at]!;
      out.equipment[i]! += s * t.equipment.density * t.equipment.schedule[at]!;
      // Design occupancy, not the hour's: outdoor air is set for the people the
      // space is designed for and runs on the HVAC schedule (no demand control).
      out.outdoorAir[i]! += s * hvac * (t.ventilation.perPerson * perPersonArea + t.ventilation.perArea);
      out.heatSet[i]! += s * (hvac > 0 ? t.control.heatOccupied : t.control.heatSetback);
      out.coolSet[i]! += s * (hvac > 0 ? t.control.coolOccupied : t.control.coolSetback);
      out.occupied[i]! += s * hvac;
    }
  }
  return out;
}
