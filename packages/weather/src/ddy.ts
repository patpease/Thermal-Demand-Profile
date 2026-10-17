/**
 * DDY → the published ASHRAE design days.
 *
 * Lifted from heat-balance-studio's `src/climate/ddy.ts`, which read one
 * object (annual heating 99.6%). This tool needs four kinds:
 *
 *   - annual heating 99.6% and 99% dry bulb (the heating design day),
 *   - annual cooling 0.4/1/2% dry bulb with mean coincident wet bulb,
 *   - MONTHLY cooling 0.4/2/5/10% dry bulb with mean coincident wet bulb, for
 *     RTS's "0.4% day of each month May–Oct" (PLAN §5),
 *   - and on every cooling day, the ASHRAE clear-sky optical depths taub and
 *     taud — the DDY supplies them, and when it does they beat a fit (PLAN §6).
 *
 * **Names are matched with anchored patterns.** A DDY also holds
 * `Ann Htg Wind 99.6% Condns WS=>MCDB`; a loose match on "Htg 99.6%" reads a
 * WIND SPEED as a temperature (Heat Balance's sibling shipped that once).
 *
 * Fields are read by their `!-` comment label, not by counting commas: the
 * object has grown fields across EnergyPlus versions and the labels have not
 * moved.
 */

export interface DdyDesignDay {
  /** The object's own name, kept so a number can be traced. */
  readonly name: string;
  readonly month: number;
  readonly day: number;
  /** °C. */
  readonly maxDryBulb: number;
  /** K. Zero on a heating day: the ASHRAE heating day is isothermal. */
  readonly dailyRange: number;
  /** Mean coincident wet bulb at the maximum, °C, when the humidity type is a wet bulb. */
  readonly wetBulb: number | null;
  readonly pressurePa: number | null;
  readonly windMs: number | null;
  /** ASHRAE clear-sky optical depths, when the day carries them. */
  readonly taub: number | null;
  readonly taud: number | null;
}

export type DdyPercent = '0.4' | '1' | '2' | '5' | '10';

export interface DdyFile {
  readonly heating996: DdyDesignDay | null;
  readonly heating99: DdyDesignDay | null;
  /** Annual cooling, DB=>MWB, by percent. */
  readonly coolingAnnual: Readonly<Partial<Record<DdyPercent, DdyDesignDay>>>;
  /** Monthly cooling, DB=>MCWB: index 0 = January, by percent. */
  readonly coolingMonthly: Readonly<Partial<Record<DdyPercent, readonly (DdyDesignDay | null)[]>>>;
  /** Every design day in the file, in file order, whatever its kind. */
  readonly all: readonly DdyDesignDay[];
  readonly problems: readonly string[];
}

const MONTHS = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december'];

const HEATING = /\bAnn Htg (99\.6|99)% Condns DB\s*$/i;
const COOLING_ANNUAL = /\bAnn Clg (\.4|1|2)% Condns DB=>MWB\s*$/i;
const COOLING_MONTHLY = /\b(January|February|March|April|May|June|July|August|September|October|November|December) (\.4|2|5|10)% Condns DB=>MCWB\s*$/i;

const percent = (s: string): DdyPercent => (s === '.4' ? '0.4' : (s as DdyPercent));

/** Split an object body into fields, each with its value and its `!-` label. */
function fields(body: string): { value: string; label: string }[] {
  const out: { value: string; label: string }[] = [];
  for (const line of body.split(/\r?\n/)) {
    const [code = '', comment = ''] = line.split('!-');
    const label = comment.trim().toLowerCase();
    // One field per line in the files as published; a field is what precedes
    // the comma or semicolon.
    const value = code.replace(/[,;]\s*$/, '').trim();
    if (code.trim() === '' && label === '') continue;
    if (/^!/.test(line.trim())) continue;
    out.push({ value, label });
  }
  return out;
}

function readDay(body: string): DdyDesignDay | null {
  const f = fields(body);
  const find = (...starts: string[]) => f.find((x) => starts.some((s) => x.label.startsWith(s)));
  const number = (...starts: string[]) => {
    const v = Number.parseFloat(find(...starts)?.value ?? '');
    return Number.isFinite(v) ? v : null;
  };
  const name = find('name')?.value ?? '';
  const maxDryBulb = number('maximum dry-bulb temperature');
  if (!name || maxDryBulb === null) return null;
  const humidityType = (find('humidity condition type', 'humidity indicating type')?.value ?? '').toLowerCase();
  return {
    name,
    month: number('month') ?? 0,
    day: number('day of month') ?? 0,
    maxDryBulb,
    dailyRange: number('daily dry-bulb temperature range') ?? 0,
    wetBulb: humidityType === 'wetbulb' ? number('wetbulb at maximum dry-bulb', 'wetbulb or dewpoint at maximum dry-bulb') : null,
    pressurePa: number('barometric pressure'),
    windMs: number('wind speed'),
    taub: number('ashrae clear sky optical depth for beam irradiance'),
    taud: number('ashrae clear sky optical depth for diffuse irradiance'),
  };
}

/**
 * The body of every `SizingPeriod:DesignDay` object, one string each.
 *
 * Scanned line by line, and an object ends at a semicolon in the CODE part of
 * a line only. A regex to the first `;` is wrong: the Wind Direction field's
 * own label is `{Degrees; N=0, S=180}`, so the object was cut off there and
 * every cooling day lost its taub and taud — read as "not given", which is a
 * plausible answer and so would never have been noticed. Whole-line comments
 * are skipped, so a commented-out object is never read.
 */
export function designDayObjects(text: string): string[] {
  const out: string[] = [];
  let current: string[] | null = null;
  for (const line of text.split(/\r?\n/)) {
    if (line.trim().startsWith('!')) continue;
    const code = line.split('!')[0] ?? '';
    if (current === null) {
      const m = /SizingPeriod:DesignDay\s*,(.*)$/i.exec(line);
      if (!m) continue;
      current = [m[1]!];
      if ((m[1]!.split('!')[0] ?? '').includes(';')) {
        out.push(current.join('\n'));
        current = null;
      }
      continue;
    }
    current.push(line);
    if (code.includes(';')) {
      out.push(current.join('\n'));
      current = null;
    }
  }
  return out;
}

export function parseDdy(text: string): DdyFile {
  const all: DdyDesignDay[] = [];
  let heating996: DdyDesignDay | null = null;
  let heating99: DdyDesignDay | null = null;
  const coolingAnnual: Partial<Record<DdyPercent, DdyDesignDay>> = {};
  const coolingMonthly: Partial<Record<DdyPercent, (DdyDesignDay | null)[]>> = {};
  const problems: string[] = [];

  for (const body of designDayObjects(text)) {
    const day = readDay(body);
    if (!day) {
      problems.push('A design day without a name or a dry bulb was skipped.');
      continue;
    }
    all.push(day);

    const h = HEATING.exec(day.name);
    if (h) {
      if (h[1] === '99.6') heating996 = day;
      else heating99 = day;
      continue;
    }
    const a = COOLING_ANNUAL.exec(day.name);
    if (a) {
      coolingAnnual[percent(a[1]!)] = day;
      continue;
    }
    const m = COOLING_MONTHLY.exec(day.name);
    if (m) {
      const p = percent(m[2]!);
      const months = (coolingMonthly[p] ??= new Array<DdyDesignDay | null>(12).fill(null));
      months[MONTHS.indexOf(m[1]!.toLowerCase())] = day;
    }
  }

  if (all.length === 0) problems.push('No design days were found in this file.');
  else if (!heating996) problems.push('This file has no annual heating 99.6% dry-bulb day.');

  return { heating996, heating99, coolingAnnual, coolingMonthly, all, problems };
}
