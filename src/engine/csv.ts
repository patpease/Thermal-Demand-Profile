/**
 * The 8760 as CSV (PLAN §7): `#` comment lines saying what made it, then one
 * row per hour with the unit in every header name. No scope text (rule 9).
 *
 * The SAME function will format the API's CSV in the Cloudflare Worker
 * (phase 08b), and a golden test will hold the two byte-identical (rule 13),
 * so everything here is a function of its arguments: no clock, no locale.
 * Numbers are fixed precision by integer arithmetic — no `toFixed` or
 * `toLocaleString` in the loop (PLAN §8: one run plus its CSV in 8 ms).
 */
import { HOURS_PER_YEAR, MONTH_START_DAY } from '@peasestudio/weather';
import type { WeatherYear } from '@peasestudio/weather';

import { APP_VERSION, BRAND } from '../config/branding.ts';
import type { BuildingInput, TermId } from '../model/types.ts';
import { toDisplay } from '../model/units.ts';
import type { Quantity, UnitSystem } from '../model/units.ts';
import type { Metrics } from './metrics.ts';
import type { Profile } from './run.ts';
import type { DesignDays } from './rts/designDays.ts';
import { ENGINE_VERSION } from './run.ts';
import { TERM_IDS } from './simulate.ts';

/** Column-name unit suffixes: the CSV's own spelling, ASCII only. */
const SUFFIX: Record<UnitSystem, { temperature: string; load: string }> = {
  IP: { temperature: 'F', load: 'kbtuh' },
  SI: { temperature: 'C', load: 'kw' },
};

/** Fixed `digits` decimals by integer arithmetic; −0 prints as 0. */
export function fixed(v: number, digits: number): string {
  const scale = 10 ** digits;
  const n = Math.round(v * scale);
  if (n === 0) return digits ? `0.${'0'.repeat(digits)}` : '0';
  const neg = n < 0;
  const a = neg ? -n : n;
  const whole = Math.floor(a / scale);
  if (!digits) return `${neg ? '-' : ''}${whole}`;
  const frac = String(a - whole * scale).padStart(digits, '0');
  return `${neg ? '-' : ''}${whole}.${frac}`;
}

/** A linear display transform (every quantity in the CSV is one): shown = si·k + c. */
function linear(q: Quantity, units: UnitSystem): { k: number; c: number } {
  const c = toDisplay(q, 0, units);
  return { k: toDisplay(q, 1, units) - c, c };
}

/** `fixed(v, 3)` and `fixed(v, 1)` for the hot loop: the same strings, no allocation of arrays or pads. */
export function f3(v: number): string {
  const n = Math.round(v * 1000);
  if (n === 0) return '0.000';
  const a = n < 0 ? -n : n;
  const w = Math.floor(a / 1000);
  const f = a - w * 1000;
  return (n < 0 ? '-' : '') + w + (f < 10 ? '.00' : f < 100 ? '.0' : '.') + f;
}
export function f1(v: number): string {
  const n = Math.round(v * 10);
  if (n === 0) return '0.0';
  const a = n < 0 ? -n : n;
  const w = Math.floor(a / 10);
  return (n < 0 ? '-' : '') + w + '.' + (a - w * 10);
}

const pad2 = (n: number) => (n < 10 ? `0${n}` : String(n));

/** "01-21 06:00": the START of hour interval i, month-day, local standard time. */
export function timestamp(i: number): string {
  return TIMESTAMPS[i] ?? stamp(i);
}
function stamp(i: number): string {
  const day = Math.floor(i / 24);
  let m = 11;
  while (MONTH_START_DAY[m]! > day) m--;
  return `${pad2(m + 1)}-${pad2(day - MONTH_START_DAY[m]! + 1)} ${pad2(i % 24)}:00`;
}

const TIMESTAMPS: readonly string[] = Array.from({ length: HOURS_PER_YEAR }, (_, i) => stamp(i));

const utcOffset = (hours: number) => {
  const sign = hours < 0 ? '-' : '+';
  const a = Math.abs(hours);
  return `UTC${sign}${pad2(Math.floor(a))}:${pad2(Math.round((a % 1) * 60))}`;
};

export const termColumn = (side: 'heating' | 'cooling', id: TermId, units: UnitSystem) => `${side}_${id.replace(/-/g, '_')}_${SUFFIX[units].load}`;

export interface CsvOptions {
  readonly units: UnitSystem;
  /** One column per load term, heating and cooling (PLAN §7). */
  readonly components?: boolean;
  /** "Boston, Massachusetts" — the place as the user named it; the weather's site otherwise. */
  readonly site?: string;
}

/** The comment lines: tool and engine, the mix, the site, the weather, the units, the inputs. */
export function csvHeader(input: BuildingInput, weather: WeatherYear, design: DesignDays, metrics: Metrics, o: CsvOptions): string[] {
  const u = o.units;
  const mix = input.mix.map((t) => `${t.label} ${fixed(t.share * 100, 0)}%`).join(' / ');
  const site = o.site ?? weather.site.label;
  const g = input.geometry;
  const e = input.envelope;
  const len = linear('length', u);
  const area = linear('area', u);
  const uv = linear('uValue', u);
  const temp = linear('temperature', u);
  const lab = u === 'IP' ? { area: 'ft2', length: 'ft', u: 'Btu/h.ft2.F', t: 'F' } : { area: 'm2', length: 'm', u: 'W/m2K', t: 'C' };
  const wwr = typeof g.wwr === 'number' ? fixed(g.wwr * 100, 0) : (['N', 'E', 'S', 'W'] as const).map((k) => `${k} ${fixed((g.wwr as Record<string, number>)[k]! * 100, 0)}`).join(' ');
  const cooling = design.cooling ? `RTS ${fixed(toDisplay('load', design.cooling.worst.peak, u), 1)} ${SUFFIX[u].load} (month ${design.cooling.worst.month})` : 'awaiting ASHRAE Ch. 18 RTF tables';
  return [
    `# ${BRAND.appName} v${APP_VERSION} | engine ${ENGINE_VERSION} | ${mix} | ${site} | ${weather.label} | ${u}`,
    `# inputs: GFA ${fixed(g.gfa * area.k, 0)} ${lab.area} | storeys ${g.storeys} | floor-to-floor ${fixed(g.floorToFloor * len.k, 2)} ${lab.length} | WWR ${wwr}% | form factor ${fixed(g.formFactor, 3)}`,
    `# envelope (${lab.u}): wall ${fixed(e.uWall * uv.k, 4)} | window ${fixed(e.uWindow * uv.k, 4)} | roof ${fixed(e.uRoof * uv.k, 4)} | ground ${fixed(e.uGround * uv.k, 4)} | SHGC ${fixed(e.shgc, 2)} | mass ${input.mass} | heat recovery ${fixed(input.heatRecovery * 100, 0)}%`,
    `# design days: heating ${fixed(toDisplay('load', design.heating.load, u), 1)} ${SUFFIX[u].load} at ${fixed(design.heating.outdoor * temp.k + temp.c, 1)} ${lab.t} (${design.conditions.heating.basis}) | cooling ${cooling} | coincident peaks are the highest rows below`,
    `# weather: ${weather.label}; ${weather.site.label} ${fixed(weather.site.latitude, 2)}, ${fixed(weather.site.longitude, 2)}; hours are intervals from the timestamp, local standard time (${utcOffset(weather.site.standardOffsetHours)}); loads are hourly means`,
    `# annual (${u === 'IP' ? 'MMBtu' : 'MWh'}): heating ${fixed(toDisplay('energy', metrics.heating.annual, u), 1)} | cooling ${fixed(toDisplay('energy', metrics.cooling.annual, u), 1)} | dhw ${fixed(toDisplay('energy', metrics.dhw.annual, u), 1)} | simultaneous ${fixed(toDisplay('energy', metrics.simultaneous.annual, u), 1)}`,
  ];
}

export function profileCsv(input: BuildingInput, weather: WeatherYear, profile: Profile, design: DesignDays, metrics: Metrics, o: CsvOptions): string {
  const u = o.units;
  const s = SUFFIX[u];
  const t = linear('temperature', u);
  const l = linear('load', u);
  const cols = [
    'hour',
    'timestamp',
    `dry_bulb_${s.temperature}`,
    'rh_pct',
    `heating_${s.load}`,
    `cooling_sensible_${s.load}`,
    `cooling_latent_${s.load}`,
    `cooling_total_${s.load}`,
    `dhw_${s.load}`,
    `simultaneous_${s.load}`,
    'occupied',
  ];
  const terms = o.components ? TERM_IDS : [];
  for (const id of terms) cols.push(termColumn('heating', id, u));
  for (const id of terms) cols.push(termColumn('cooling', id, u));
  const out: string[] = [...csvHeader(input, weather, design, metrics, o), cols.join(',')];
  // Loads to 0.001 kBtu/h (0.3 W) or 0.001 kW (1 W); temperature and RH to 0.1.
  const p = profile;
  const hc = terms.map((id) => p.components.heating[id]);
  const cc = terms.map((id) => p.components.cooling[id]);
  const db = weather.dryBulbC;
  const rh = weather.relativeHumidityPct;
  for (let i = 0; i < HOURS_PER_YEAR; i++) {
    let row =
      i +
      ',' +
      timestamp(i) +
      ',' +
      f1(db[i]! * t.k + t.c) +
      ',' +
      f1(rh[i]!) +
      ',' +
      f3(p.heating[i]! * l.k) +
      ',' +
      f3(p.coolingSensible[i]! * l.k) +
      ',' +
      f3(p.coolingLatent[i]! * l.k) +
      ',' +
      f3(p.coolingTotal[i]! * l.k) +
      ',' +
      f3(p.dhw[i]! * l.k) +
      ',' +
      f3(p.simultaneous[i]! * l.k) +
      (p.occupied[i] ? ',1' : ',0');
    for (let k = 0; k < hc.length; k++) row += ',' + f3(hc[k]![i]! * l.k);
    for (let k = 0; k < cc.length; k++) row += ',' + f3(cc[k]![i]! * l.k);
    out.push(row);
  }
  return `${out.join('\n')}\n`;
}

