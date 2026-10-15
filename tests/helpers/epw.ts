/**
 * A believable EPW, built rather than committed: eight header lines, then
 * one row per hour with all 35 columns. Values are chosen so a test can tell
 * which hour landed where: dry bulb = (hour index) / 1000 unless overridden.
 */
export interface EpwOptions {
  readonly leap?: boolean;
  readonly startWeekday?: string;
  readonly designConditions?: string;
  /** Replace a column's value in one row: [hour index, column, value]. */
  readonly edits?: readonly (readonly [number, number, string])[];
  readonly dryBulb?: (i: number) => number;
  readonly rows?: (rows: string[]) => string[];
}

export const DESIGN_CONDITIONS_LINE =
  'DESIGN CONDITIONS,1,2025 ASHRAE Handbook -- Fundamentals - Chapter 14 Climatic Design Information,Heating,1,-13.1,-10.2,-23.7,0.4,-11.2,-21.1,0.6,-8.6,13.8,3.5,12.6,-0.8,7.1,300,0.591,Cooling,7,8.0,32.8,22.9,31.1,22.1,29.2,21.2,24.4,30.2,23.6,28.6,22.8,27.2,5.9,240';

export function epw(options: EpwOptions = {}): string {
  const header = [
    'LOCATION,Test Station,MA,USA,SRC-TMYx,725090,42.36100,-71.01000,-5.0,3.7',
    options.designConditions ?? 'DESIGN CONDITIONS,0',
    'TYPICAL/EXTREME PERIODS,0',
    'GROUND TEMPERATURES,2,.5,,,,1.11,0.10,1.89,4.69,12.02,17.68,21.50,22.66,20.68,16.29,10.42,4.97,2,,,,4.82,3.02,3.39,4.88,9.79,14.22,17.77,19.67,19.26,16.77,12.73,8.44',
    'HOLIDAYS/DAYLIGHT SAVINGS,No,0,0,0',
    'COMMENTS 1,Synthetic fixture',
    'COMMENTS 2,',
    `DATA PERIODS,1,1,Data,${options.startWeekday ?? 'Sunday'},1/ 1,12/31`,
  ];
  const days = [31, options.leap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
  let rows: string[] = [];
  let i = 0;
  for (let month = 1; month <= 12; month++) {
    for (let day = 1; day <= days[month - 1]!; day++) {
      for (let hour = 1; hour <= 24; hour++) {
        const leapDay = month === 2 && day === 29;
        const db = leapDay ? -50 : (options.dryBulb?.(i) ?? i / 1000);
        const cols = [
          '2019', String(month), String(day), String(hour), '0', '?9?9',
          db.toFixed(3), (db - 5).toFixed(3), '60', '101000',
          '0', '0', '300', String(hour * 10), String(hour * 20), String(hour * 5),
          '0', '0', '0', '0', '180', '4.5', '10', '10', '9999', '77777', '0', '999999999', '0', '0.08', '0', '88', '0.13', '0', '0',
        ];
        if (!leapDay) {
          for (const [at, column, value] of options.edits ?? []) if (at === i) cols[column] = value;
          i++;
        }
        rows.push(cols.join(','));
      }
    }
  }
  if (options.rows) rows = options.rows(rows);
  return [...header, ...rows].join('\n');
}
