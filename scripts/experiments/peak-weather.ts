/**
 * `npm run experiment:peak-weather` — EXPERIMENT for the owner (R4, 18 Oct
 * 2026): is a colder or warmer day than the design condition part of why
 * the 8760's coincident peak sits above the design day?
 *
 * For the test office in Boston 2024 and Atlanta TMY3, with the app's
 * default 2 h warm-up (PNNL-23269 §2.4.5, step, outdoor air closed until
 * occupancy; in the engine since 18 Oct 2026) and with it turned off, it
 * prints the design day's weather beside the
 * coincident-peak day's, and splits the coincident peak into
 *   design day  → the same steady-state (heating) or RTS (cooling) method
 *                 re-run at THAT day's weather  (the weather part)
 *               → the 8760's hour                (the dynamic part:
 *                 recovery, stored heat, real sun, the hour's gains)
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';

import { HOURS_PER_YEAR, humidityRatioFromDewPoint, parseEpw, standardPressure, wetBulb } from '@peasestudio/weather';
import type { WeatherYear } from '@peasestudio/weather';

import { blend } from '../../src/engine/blend.ts';
import { surfaces } from '../../src/engine/geometry.ts';
import { metrics } from '../../src/engine/metrics.ts';
import { designCooling } from '../../src/engine/rts/cooling.ts';
import { designDays } from '../../src/engine/rts/designDays.ts';
import { designHeating } from '../../src/engine/rts/heating.ts';
import { RTS_TABLES } from '../../src/engine/rts/tables.ts';
import { run } from '../../src/engine/run.ts';
import { groundTemperature } from '../../src/engine/terms.ts';
import type { BuildingInput } from '../../src/model/types.ts';
import { boston2024, bostonOffice } from '../../tests/helpers/fixtures.ts';
import { readZipEntry } from '../validate/zip.ts';
import { noWarmup } from './warmup.ts';

const kBtuh = (w: number) => (w * 3.412142) / 1000;
const tons = (w: number) => w / 3516.853;
const F = (c: number) => (c * 9) / 5 + 32;
const dF = (k: number) => (k * 9) / 5;
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const START = [0, 31, 59, 90, 120, 151, 181, 212, 243, 273, 304, 334];
const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const dayOf = (i: number) => Math.floor(i / 24);
const monthOf = (d: number) => { let m = 11; while (START[m]! > d) m--; return m; };
const date = (w: WeatherYear, i: number) => { const d = dayOf(i); const m = monthOf(d); return `${DAYS[(w.firstWeekday + d) % 7]} ${MONTHS[m]} ${d - START[m]! + 1} ${String(i % 24).padStart(2, '0')}:00`; };
const slice = (a: readonly number[], from: number, n: number) => Array.from({ length: n }, (_, k) => a[(from + k + HOURS_PER_YEAR) % HOURS_PER_YEAR]!);
const mean = (a: number[]) => a.reduce((x, y) => x + y, 0) / a.length;

function analyse(input: BuildingInput, w: WeatherYear) {
  const p = run(input, w);
  const d = designDays(input, w);
  const m = metrics(p, d, input.mix, input.geometry.gfa, '5A');
  const s = surfaces(input.geometry);
  const densityRatio = standardPressure(w.site.elevation) / 101325;
  const designOutdoorAir = Math.max(...blend(input.mix, w.firstWeekday).outdoorAir) * input.geometry.gfa;
  const groundC = groundTemperature(w.dryBulbC).value;

  // Heating: the coincident hour's weather, and the steady state re-run at it.
  const hi = m.heating.coincident.hour;
  const hDay = dayOf(hi) * 24;
  const heatAtActual = designHeating(input, s, { ...d.conditions, heating: { dryBulb: w.dryBulbC[hi]!, basis: 'actual hour' } }, { designOutdoorAir, groundC, densityRatio }).load;
  const below = w.dryBulbC.filter((t) => t < d.conditions.heating.dryBulb).length;

  // Cooling: the coincident day's weather, and RTS re-run on a design day built from it.
  const ci = m.cooling.coincident.hour % HOURS_PER_YEAR;
  const cDay = dayOf(ci) * 24;
  const dayT = slice(w.dryBulbC, cDay, 24);
  const maxT = Math.max(...dayT);
  const atMax = cDay + dayT.indexOf(maxT);
  const wbAtMax = wetBulb(maxT, humidityRatioFromDewPoint(w.dewPointC[atMax]!, d.conditions.pressurePa), d.conditions.pressurePa);
  const month = monthOf(dayOf(ci)) + 1;
  const designMonth = d.cooling!.worst.condition;
  const monthDesign = d.conditions.cooling.find((c) => c.month === month) ?? designMonth;
  const actualDay = { ...monthDesign, month, maxDryBulb: maxT, dailyRange: maxT - Math.min(...dayT), wetBulb: wbAtMax, basis: 'actual day' };
  const coolAtActual = designCooling(input, s, w.site, { ...d.conditions, cooling: [actualDay] }, RTS_TABLES, { densityRatio }).worst;
  const ghiDay = slice(w.ghiWm2, cDay, 24).reduce((a, b) => a + b, 0) / 1000;

  // The same peaks with Mondays (the morning after a weekend at setback) left out.
  const notMonday = (i: number) => (w.firstWeekday + dayOf(i)) % 7 !== 0;
  const maxWhere = (a: Float64Array) => { let best = 0, at = 0; for (let i = 0; i < a.length; i++) if (notMonday(i) && a[i]! > best) { best = a[i]!; at = i; } return { value: best, when: date(w, at) }; };
  const heatNoMon = maxWhere(p.heating);
  const coolNoMon = maxWhere(p.coolingTotal);
  return {
    noMonday: { heat: heatNoMon, cool: coolNoMon },
    heat: {
      design: m.heating.designDay!.value, designDb: d.conditions.heating.dryBulb, designBasis: d.conditions.heating.basis,
      coincident: m.heating.coincident.value, when: date(w, hi), hourDb: w.dryBulbC[hi]!,
      dayMin: Math.min(...slice(w.dryBulbC, hDay, 24)), dayMean: mean(slice(w.dryBulbC, hDay, 24)), prior24Mean: mean(slice(w.dryBulbC, hi - 24, 24)),
      atActual: heatAtActual, hoursBelowDesign: below, yearMin: Math.min(...w.dryBulbC),
    },
    cool: {
      design: m.cooling.designDay!.value, designMonth: designMonth.month, designMax: designMonth.maxDryBulb, designRange: designMonth.dailyRange, designWb: designMonth.wetBulb, designPeakHour: d.cooling!.worst.peakHour,
      coincident: m.cooling.coincident.value, when: date(w, ci), hourDb: w.dryBulbC[ci]!, dayMax: maxT, dayRange: actualDay.dailyRange, dayWb: wbAtMax, ghiDayKWh: ghiDay,
      atActual: coolAtActual.peak, atActualHour: coolAtActual.peakHour, yearMax: Math.max(...w.dryBulbC),
    },
  };
}

const base = bostonOffice();
const variants = { 'no warm-up': { ...base, mix: [noWarmup(base.mix[0]!)] }, 'app default (2 h warm-up)': base };
const zip = new Uint8Array(readFileSync(resolve(import.meta.dirname, '../../data/validation/cache/ASHRAE901_epw.zip')));
const atlanta = parseEpw(new TextDecoder('latin1').decode(readZipEntry(zip, (n) => n.includes('Atlanta'))), { source: 'upload' }).year!;
const weathers = { 'Boston 2024 (ERA5)': boston2024(), 'Atlanta TMY3': atlanta };

const L = ['# Coincident peak vs design day: the weather (R4)', '', 'Generated by `npm run experiment:peak-weather`. The test office; "app default (2 h warm-up)" is the app since 18 Oct 2026 (PNNL-23269 §2.4.5, step, outdoor air closed until occupancy); "no warm-up" is the engine with it turned off, as the app was before. **Weather part** = the design method re-run at the coincident day\'s weather, minus the design day. **Dynamic part** = the 8760 hour minus that.', ''];
const out: Record<string, unknown> = {};
for (const [wName, w] of Object.entries(weathers)) {
  L.push(`## ${wName}`, '');
  const rows = Object.fromEntries(Object.entries(variants).map(([v, input]) => [v, analyse(input, w)]));
  out[wName] = rows;
  const h0 = rows['no warm-up']!.heat;
  L.push(`**Heating design day:** ${F(h0.designDb).toFixed(1)} °F (${h0.designBasis}). The year's coldest hour is ${F(h0.yearMin).toFixed(1)} °F; ${h0.hoursBelowDesign} hours are below the design dry bulb.`, '');
  L.push('| Heating | Coincident hour | Dry bulb that hour | Day min / mean | Prior 24 h mean | Design day | Steady state at that hour | Weather part | Dynamic part | 8760 coincident |', '|---|---|--:|--:|--:|--:|--:|--:|--:|--:|');
  for (const [v, r] of Object.entries(rows)) {
    const h = r.heat;
    L.push(`| ${v} | ${h.when} | ${F(h.hourDb).toFixed(1)} °F | ${F(h.dayMin).toFixed(1)} / ${F(h.dayMean).toFixed(1)} °F | ${F(h.prior24Mean).toFixed(1)} °F | ${kBtuh(h.design).toFixed(0)} kBtu/h | ${kBtuh(h.atActual).toFixed(0)} kBtu/h | ${(kBtuh(h.atActual - h.design) >= 0 ? '+' : '') + kBtuh(h.atActual - h.design).toFixed(0)} | ${(kBtuh(h.coincident - h.atActual) >= 0 ? "+" : "") + kBtuh(h.coincident - h.atActual).toFixed(0)} | ${kBtuh(h.coincident).toFixed(0)} kBtu/h |`);
  }
  const c0 = rows['no warm-up']!.cool;
  L.push('', `**Cooling design day:** ${MONTHS[c0.designMonth - 1]}, ${F(c0.designMax).toFixed(1)} °F max, ${dF(c0.designRange).toFixed(1)} °F range, ${F(c0.designWb).toFixed(1)} °F MCWB, peak at ${String(c0.designPeakHour).padStart(2, '0')}:00. The year's hottest hour is ${F(c0.yearMax).toFixed(1)} °F.`, '');
  L.push('| Cooling | Coincident hour | Dry bulb that hour | Day max / range | Wet bulb at max | Day GHI | Design day | RTS on that day | Weather part | Dynamic part | 8760 coincident |', '|---|---|--:|--:|--:|--:|--:|--:|--:|--:|--:|');
  for (const [v, r] of Object.entries(rows)) {
    const c = r.cool;
    L.push(`| ${v} | ${c.when} | ${F(c.hourDb).toFixed(1)} °F | ${F(c.dayMax).toFixed(1)} / ${dF(c.dayRange).toFixed(1)} °F | ${F(c.dayWb).toFixed(1)} °F | ${c.ghiDayKWh.toFixed(1)} kWh/m² | ${tons(c.design).toFixed(0)} tons | ${tons(c.atActual).toFixed(0)} tons (${String(c.atActualHour).padStart(2, '0')}:00) | ${(tons(c.atActual - c.design) >= 0 ? '+' : '') + tons(c.atActual - c.design).toFixed(0)} | ${(tons(c.coincident - c.atActual) >= 0 ? '+' : '') + tons(c.coincident - c.atActual).toFixed(0)} | ${tons(c.coincident).toFixed(0)} tons |`);
  }
  L.push('', '**Mondays left out** (the morning after a weekend at setback):', '', '| Variant | Heating peak, no Mondays | ÷ design | Cooling peak, no Mondays | ÷ design |', '|---|--:|--:|--:|--:|');
  for (const [v, r] of Object.entries(rows)) L.push(`| ${v} | ${kBtuh(r.noMonday.heat.value).toFixed(0)} kBtu/h (${r.noMonday.heat.when}) | ${(r.noMonday.heat.value / r.heat.design).toFixed(2)} | ${tons(r.noMonday.cool.value).toFixed(0)} tons (${r.noMonday.cool.when}) | ${(r.noMonday.cool.value / r.cool.design).toFixed(2)} |`);
  L.push('');
}
writeFileSync(resolve(import.meta.dirname, '../../docs/experiments/peak-weather.md'), L.join('\n') + '\n');
writeFileSync(resolve(import.meta.dirname, '../../docs/experiments/peak-weather.json'), JSON.stringify(out, null, 2) + '\n');
console.log(L.join('\n'));
