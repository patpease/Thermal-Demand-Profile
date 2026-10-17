/**
 * The climate zone from the weather year's degree days (PLAN §4: "ASHRAE 169
 * climate zone — Derived").
 *
 * The thermal number comes from heating degree days base 18 °C and cooling
 * degree days base 10 °C, by ASHRAE 169's thermal criteria (also IECC Table
 * C301.3). Only the zone 3 row (CDD10 ≤ 3500 and HDD18 ≤ 2000) has been
 * checked against the published table in this repo; the other boundaries
 * are the table as this tool reads it and are listed in BACKLOG for the
 * owner to confirm. The moisture letter needs precipitation, which no
 * weather year here carries: it is the user's choice, shown as such.
 *
 * Zone 0 folds into 1, and 7 and 8 carry no letter, as the stock does
 * (zones.ts).
 */
import { DAYS_PER_YEAR } from '@peasestudio/weather';

import type { ClimateZone } from './zones.ts';
import { ZONES } from './zones.ts';

export interface DegreeDays {
  /** °C·day, base 18 °C. */
  readonly hdd18: number;
  /** °C·day, base 10 °C. */
  readonly cdd10: number;
}

/** From daily mean dry bulb. */
export function degreeDays(dryBulbC: readonly number[]): DegreeDays {
  let hdd18 = 0;
  let cdd10 = 0;
  for (let d = 0; d < DAYS_PER_YEAR; d++) {
    let sum = 0;
    for (let h = d * 24; h < d * 24 + 24; h++) sum += dryBulbC[h]!;
    const mean = sum / 24;
    hdd18 += Math.max(0, 18 - mean);
    cdd10 += Math.max(0, mean - 10);
  }
  return { hdd18, cdd10 };
}

/** ASHRAE 169 thermal climate zone number, 1–8 (0 folded into 1). */
export function thermalZone({ hdd18, cdd10 }: DegreeDays): number {
  if (cdd10 > 5000) return 1;
  if (cdd10 > 3500) return 2;
  if (hdd18 <= 2000) return 3;
  if (hdd18 <= 3000) return 4;
  if (hdd18 <= 4000) return 5;
  if (hdd18 <= 5000) return 6;
  if (hdd18 <= 7000) return 7;
  return 8;
}

export type Moisture = 'A' | 'B' | 'C';

/** The letters the stock knows for a thermal number. */
export function moistureOptions(n: number): readonly Moisture[] {
  return (['A', 'B', 'C'] as const).filter((m) => (ZONES as readonly string[]).includes(`${n}${m}`));
}

/** Number + letter → a zone the stock knows; the letter is dropped where none exists. */
export function zoneOf(n: number, moisture: Moisture): ClimateZone {
  if (n >= 7) return String(n) as ClimateZone;
  const options = moistureOptions(n);
  const letter = options.includes(moisture) ? moisture : options[0]!;
  return `${n}${letter}` as ClimateZone;
}

/** "5A" → 5. */
export const zoneNumber = (z: ClimateZone): number => Number.parseInt(z, 10);
