/**
 * Typical days (PLAN §6, §7): the hour-of-day mean of each month, weekdays
 * and weekends separately, for any hourly series — totals for the Simple
 * view, each term for the Detailed one.
 */
import { HOURS_PER_YEAR, monthOfHour, weekdayOfHour } from '@peasestudio/weather';

export type DayType = 'weekday' | 'weekend';

/** [month 0–11][hour 0–23], W. */
export type TypicalDays = readonly (readonly number[])[];

export function typicalDays(series: ArrayLike<number>, firstWeekday: number, day: DayType): TypicalDays {
  const sum = Array.from({ length: 12 }, () => new Array<number>(24).fill(0));
  const count = Array.from({ length: 12 }, () => new Array<number>(24).fill(0));
  for (let i = 0; i < HOURS_PER_YEAR; i++) {
    const weekend = weekdayOfHour(i, firstWeekday) >= 5;
    if ((day === 'weekend') !== weekend) continue;
    const m = monthOfHour(i) - 1;
    sum[m]![i % 24]! += series[i]!;
    count[m]![i % 24]!++;
  }
  return sum.map((row, m) => row.map((v, h) => (count[m]![h]! > 0 ? v / count[m]![h]! : 0)));
}
