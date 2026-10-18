/**
 * `npm run experiment:optimal-start` — an EXPERIMENT for the owner's review
 * (R3, 18 Oct 2026), not app code: does a morning warm-up (optimal start)
 * bring the 8760's coincident peaks back toward the design days?
 *
 * Variants, on the test office (tests/helpers/fixtures.ts):
 *   today   HVAC and occupied setpoints step on at occupancy (06:00).
 *   step    occupied setpoints from 1.5 h earlier (04:30), outdoor air still
 *           from 06:00 (closed during warm-up).
 *   ramp    the setpoint ramps linearly from setback at 04:30 to occupied
 *           at 06:00, outdoor air from 06:00.
 *   PNNL-23269 §2.4.5's two: 2 h of occupied setpoint (non-optimum), and
 *           a 2 h ramp through 1/3 and 2/3 of the setback gap (optimum).
 * Built from the engine's own inputs, no engine change: an HVAC fraction of
 * 1e-9 gives occupied setpoints with no outdoor air, and identical copies of
 * the type blended by share give a part-hour start (the hour's mean
 * setpoint).
 *
 * Weather: Boston 2024 ERA5 (the app's example year) and Atlanta TMY3 (the
 * year PNNL simulates its 3A prototypes on, cached by validate:pnnl).
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';

import { parseEpw } from '@peasestudio/weather';
import type { WeatherYear } from '@peasestudio/weather';

import { metrics } from '../../src/engine/metrics.ts';
import { designDays } from '../../src/engine/rts/designDays.ts';
import { run } from '../../src/engine/run.ts';
import type { BuildingInput, TypeParams } from '../../src/model/types.ts';
import { boston2024, bostonOffice } from '../../tests/helpers/fixtures.ts';
import { readZipEntry } from '../validate/zip.ts';

const EPS = 1e-9;
const ON = 6; // the office's HVAC start, hour index (06:00)

/** Mean over each hour of a setpoint ramp from `start` to `end` (hours of day), 0–1. */
function rampFractions(start: number, end: number): number[] {
  const f = (t: number) => Math.min(1, Math.max(0, (t - start) / (end - start)));
  return Array.from({ length: 24 }, (_, h) => {
    let s = 0;
    for (let k = 0; k < 60; k++) s += f(h + (k + 0.5) / 60);
    return s / 60;
  });
}

/** Step: occupied from `start` (part hour = its share of the hour). */
const stepFractions = (start: number, end: number) => Array.from({ length: 24 }, (_, h) => Math.min(1, Math.max(0, Math.min(h + 1, end) - Math.max(h, start))));

/**
 * The type as blended copies so each warm-up hour's mean setpoint is
 * `frac[h]` of the way to occupied, with no outdoor air before `ON`.
 */
function withWarmup(t: TypeParams, frac: number[]): TypeParams[] {
  const warm = frac.map((v, h) => (h < ON ? v : 0));
  const levels = [...new Set(warm.filter((v) => v > 1e-12))].sort((a, b) => a - b);
  if (levels.length === 0) return [t];
  // Copy k is "on" in every warm-up hour whose fraction is at least level k.
  const cuts = [0, ...levels];
  const copies: TypeParams[] = [];
  for (let k = 0; k < cuts.length; k++) {
    const share = (k + 1 < cuts.length ? cuts[k + 1]! : 1) - cuts[k]!;
    if (share <= 1e-12) continue;
    const on = k + 1 < cuts.length ? cuts[k + 1]! : 1; // this copy is on where warm ≥ on
    const hvac = t.control.hvac.map((v, h) => (h < ON && warm[h]! >= on - 1e-12 ? EPS : v));
    copies.push({ ...t, share: t.share * share, control: { ...t.control, hvac } });
  }
  if (copies.length > 5) throw new Error('more than five levels');
  return copies;
}

const toKBtuh = (w: number) => w * 3.412142 / 1000;
const toTons = (w: number) => w / 3516.853;
const kwhM2 = (a: ArrayLike<number>, gfa: number) => { let s = 0; for (let i = 0; i < a.length; i++) s += a[i]!; return s / 1000 / gfa; };
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const START = [0, 31, 59, 90, 120, 151, 181, 212, 243, 273, 304, 334];
const when = (i: number) => { const d = Math.floor(i / 24); let m = 11; while (START[m]! > d) m--; return `${MONTHS[m]} ${d - START[m]! + 1} ${String(i % 24).padStart(2, '0')}:00`; };

function runCase(input: BuildingInput, w: WeatherYear) {
  const p = run(input, w);
  const d = designDays(input, w);
  const m = metrics(p, d, input.mix, input.geometry.gfa, '5A');
  const gfa = input.geometry.gfa;
  return {
    heatDesign: m.heating.designDay!.value, heatCoinc: m.heating.coincident.value, heatWhen: when(m.heating.coincident.hour),
    coolDesign: m.cooling.designDay?.value ?? NaN, coolCoinc: m.cooling.coincident.value, coolWhen: when(m.cooling.coincident.hour % 8760),
    heatAnnual: kwhM2(p.heating, gfa), coolAnnual: kwhM2(p.coolingSensible, gfa) + kwhM2(p.coolingLatent, gfa),
    // The 99th percentile hour: what the peak is when the single worst morning is set aside.
    heatP99: pct(p.heating, 0.99), coolP99: pct(p.coolingSensible, 0.99),
    // The peak hour split: the zones' own load vs the coil bringing outdoor air to supply.
    heatZones: p.heating[m.heating.coincident.hour]! - p.coil.heating[m.heating.coincident.hour]!,
    heatCoil: p.coil.heating[m.heating.coincident.hour]!,
    heatDesignCoil: d.heating.components['outdoor-air'] ?? 0,
    // The same peak hour's day: hourly heating 03:00–10:00.
    heatMorning: Array.from({ length: 8 }, (_, k) => p.heating[Math.floor(m.heating.coincident.hour / 24) * 24 + 3 + k]!),
  };
}
const pct = (a: ArrayLike<number>, q: number) => { const s = Array.from(a).filter((v) => v > 0).sort((x, y) => x - y); return s[Math.floor(q * (s.length - 1))] ?? 0; };

const base = bostonOffice();
const t = base.mix[0]!;
const variants = {
  today: base,
  step: { ...base, mix: withWarmup(t, stepFractions(ON - 1.5, ON)) },
  ramp: { ...base, mix: withWarmup(t, rampFractions(ON - 1.5, ON)) },
  // PNNL-23269 §2.4.5: 2 h early; optimum start ramps through two intermediate
  // setpoints (thirds), non-optimum steps to occupied for the 2 h.
  'step 2 h (PNNL non-optimum)': { ...base, mix: withWarmup(t, stepFractions(ON - 2, ON)) },
  'ramp 2 h in thirds (PNNL optimum)': { ...base, mix: withWarmup(t, Array.from({ length: 24 }, (_, h) => (h === ON - 2 ? 1 / 3 : h === ON - 1 ? 2 / 3 : 0))) },
} satisfies Record<string, BuildingInput>;

const atlantaZip = readFileSync(resolve(import.meta.dirname, '../../data/validation/cache/ASHRAE901_epw.zip'));
const atlanta = parseEpw(new TextDecoder().decode(readZipEntry(new Uint8Array(atlantaZip), (n) => n.includes('Atlanta'))), { source: 'upload' }).year!;
const weathers = { 'Boston 2024 (ERA5)': boston2024(), 'Atlanta TMY3': atlanta };

const L: string[] = ['# Optimal start — experiment (R3)', '', 'Generated by `npm run experiment:optimal-start`. The test office (250,003 ft², 12 storeys, HVAC 06:00–19:00, setback 60/85 °F, weekends set back), unchanged but for the warm-up. Not app behaviour.', ''];
const json: Record<string, unknown> = {};
for (const [wName, w] of Object.entries(weathers)) {
  L.push(`## ${wName}`, '', '| Variant | Heating design | Heating coincident (when) | ÷ design | Heating 99th pct hour | Cooling design | Cooling coincident (when) | ÷ design | Cooling 99th pct hour | Annual heating | Annual cooling |', '|---|--:|--:|--:|--:|--:|--:|--:|--:|--:|--:|');
  const rows: Record<string, ReturnType<typeof runCase>> = {};
  for (const [vName, input] of Object.entries(variants)) {
    const r = runCase(input, w);
    rows[vName] = r;
    L.push(`| ${vName} | ${toKBtuh(r.heatDesign).toFixed(0)} kBtu/h | ${toKBtuh(r.heatCoinc).toFixed(0)} kBtu/h (${r.heatWhen}) | ${(r.heatCoinc / r.heatDesign).toFixed(2)} | ${toKBtuh(r.heatP99).toFixed(0)} | ${toTons(r.coolDesign).toFixed(0)} tons | ${toTons(r.coolCoinc).toFixed(0)} tons (${r.coolWhen}) | ${(r.coolCoinc / r.coolDesign).toFixed(2)} | ${toTons(r.coolP99).toFixed(0)} | ${r.heatAnnual.toFixed(1)} kWh/m² | ${r.coolAnnual.toFixed(1)} kWh/m² |`);
  }
  L.push('', 'Peak heating hour split — zones vs the outdoor-air coil (kBtu/h); the design day\'s coil term for comparison:', '', '| Variant | Zones | Coil | Design-day coil |', '|---|--:|--:|--:|');
  for (const [vName, r] of Object.entries(rows)) L.push(`| ${vName} | ${toKBtuh(r.heatZones).toFixed(0)} | ${toKBtuh(r.heatCoil).toFixed(0)} | ${toKBtuh(r.heatDesignCoil).toFixed(0)} |`);
  L.push('', 'That morning, hourly heating (kBtu/h), hours starting 03:00 … 10:00:', '', '| Variant | 03 | 04 | 05 | 06 | 07 | 08 | 09 | 10 |', '|---|--:|--:|--:|--:|--:|--:|--:|--:|');
  for (const [vName, r] of Object.entries(rows)) L.push(`| ${vName} | ${r.heatMorning.map((v) => toKBtuh(v).toFixed(0)).join(' | ')} |`);
  L.push('');
  json[wName] = rows;
}
L.push(
  '## Sources (research, 18 Oct 2026)',
  '',
  '- ASHRAE 90.1-2016/2022 §6.4.3.3.3 Optimum Start Controls: required for systems with setback and DDC; an algorithm of space vs occupied setpoint, outdoor temperature and time to occupancy. No duration or ramp is set. (90.1-2019 not read; its neighbours match.)',
  '- ASHRAE 90.1-2022 §6.4.3.4.2 Shutoff Damper Controls: outdoor air dampers shut during preoccupancy warm-up, cool-down and setback (except when outdoor air reduces energy cost).',
  '- ASHRAE Guideline 36-2021 (Addendum e, 2024) §5.3.7: warm-up time computed per zone, under 3 h; occupied setpoint as a step at the computed start; minimum outdoor air off outside occupied mode.',
  '- PNNL-23269 (2014) §2.4.5: prototypes start 2 h before occupancy — non-optimum steps to the occupied setpoint for 2 h, optimum ramps through two intermediate setpoints (thirds). <https://www.pnnl.gov/main/publications/external/technical_reports/PNNL-23269.pdf>',
  '- PNNL 90.1-2019 Medium Office IDF (Buffalo): 05–06 and 06–07 intermediate setpoints, fans from 06:00, outdoor air from 07:00; the winter design day carries the same ramp.',
  '- EnergyPlus AvailabilityManager:OptimumStart: maximum start 6 h by default; steps to the occupied setpoint during the early start.',
  '- ASHRAE Fundamentals 2013 Ch. 18 (heating safety factors and load allowances): historically 10–20% for warm-up; a combined warm-up/safety allowance of 20–25% is fairly common.',
  '',
  'No source gives 1.5 h; PNNL\'s 2 h is the cited fixed duration.',
  '',
);
writeFileSync(resolve(import.meta.dirname, '../../docs/experiments/optimal-start.md'), L.join('\n') + '\n');
writeFileSync(resolve(import.meta.dirname, '../../docs/experiments/optimal-start.json'), JSON.stringify(json, null, 2) + '\n');
console.log(L.join('\n'));
