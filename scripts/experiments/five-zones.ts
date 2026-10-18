/**
 * `npm run experiment:five-zones` — EXPERIMENT for the owner (R5, 18 Oct
 * 2026), not app behaviour: what changes if the 8760's two zones (one
 * perimeter ring + core) become five (a zone per face, N/E/S/W, mitred at
 * 45°, + core)?
 *
 * Cases, on the test office (tests/helpers/fixtures.ts):
 *   today            two zones, no warm-up (the shipped engine of this branch)
 *   two + warm-up    two zones, 2 h step warm-up (PNNL-23269 §2.4.5)
 *   five 15 ft       five zones, 15 ft perimeter (90.1 App. G), warm-up
 *   five 20 ft       five zones, 20 ft perimeter (sensitivity), warm-up
 * The warm-up is applied as scripts/experiments/warmup.ts does it
 * (stepFractions(ON − 2, ON)): occupied setpoints from 04:00, outdoor air
 * closed until 06:00. The design days do not change with the zoning.
 *
 * Weather: Boston 2024 ERA5 (the app's example year, fixture) and Atlanta
 * TMY3 (data/validation/cache/ASHRAE901_epw.zip, cached by validate:pnnl).
 */
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';

import { parseEpw } from '@peasestudio/weather';
import type { WeatherYear } from '@peasestudio/weather';

import { surfaces } from '../../src/engine/geometry.ts';
import { metrics } from '../../src/engine/metrics.ts';
import { designDays } from '../../src/engine/rts/designDays.ts';
import { run } from '../../src/engine/run.ts';
import type { Profile, RunOptions } from '../../src/engine/run.ts';
import { TERM_IDS } from '../../src/engine/simulate.ts';
import type { BuildingInput, ZoneId } from '../../src/model/types.ts';
import { boston2024, bostonOffice } from '../../tests/helpers/fixtures.ts';
import { readZipEntry } from '../validate/zip.ts';
import { noWarmup } from './warmup.ts';

const kBtuh = (w: number) => (w * 3.412142) / 1000;
const tons = (w: number) => w / 3516.853;
const kW = (w: number) => w / 1000;
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const START = [0, 31, 59, 90, 120, 151, 181, 212, 243, 273, 304, 334];
const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const date = (w: WeatherYear, i: number) => {
  const d = Math.floor(i / 24);
  let m = 11;
  while (START[m]! > d) m--;
  return `${DAYS[(w.firstWeekday + d) % 7]} ${MONTHS[m]} ${d - START[m]! + 1} ${String(i % 24).padStart(2, '0')}:00`;
};
const ZONE_LABEL: Record<ZoneId, string> = { perimeter: 'perimeter', core: 'core', 'perimeter-N': 'north', 'perimeter-E': 'east', 'perimeter-S': 'south', 'perimeter-W': 'west' };
const MORNING = [3, 4, 5, 6, 7, 8, 9, 10];

// The fixture carries the app's 2 h warm-up (R3); "today" turns it off.
const warm = bostonOffice();
const base: BuildingInput = { ...warm, mix: warm.mix.map(noWarmup) };
const FT = 0.3048;
const cases: Record<string, { input: BuildingInput; options: RunOptions }> = {
  'today (two zones, no warm-up)': { input: base, options: { zones: 'two' } },
  'two zones + warm-up': { input: warm, options: { zones: 'two' } },
  'five zones, 15 ft + warm-up': { input: warm, options: { zones: 'five', perimeterDepthM: 15 * FT } },
  'five zones, 20 ft + warm-up': { input: warm, options: { zones: 'five', perimeterDepthM: 20 * FT } },
};

function zoneSplit(p: Profile, i: number, side: 'heating' | 'cooling') {
  const out: Record<string, number> = {};
  for (const [id, z] of Object.entries(p.zones)) out[ZONE_LABEL[id as ZoneId]] = z![side][i]!;
  out.coil = p.coil[side][i]!;
  if (side === 'cooling') out.latent = p.coolingLatent[i]!;
  return out;
}

/** The zone carrying the most at that hour — in watts, or per m² of its floor when `af` is given. */
function driver(split: Record<string, number>, af?: Record<string, number>) {
  let best = '';
  let v = -1;
  for (const [k, x] of Object.entries(split)) {
    if (k === 'coil' || k === 'latent') continue;
    const y = af ? x / af[k]! : x;
    if (y > v) ((v = y), (best = k));
  }
  return best;
}

function analyse(input: BuildingInput, options: RunOptions, w: WeatherYear, design: ReturnType<typeof designDays>) {
  const gfa = input.geometry.gfa;
  const p = run(input, w, options);
  const m = metrics(p, design, input.mix, gfa, null);
  const hi = m.heating.coincident.hour;
  const ci = m.cooling.coincident.hour;
  const heatSplit = zoneSplit(p, hi, 'heating');
  const coolSplit = zoneSplit(p, ci, 'cooling');
  const morning = (i: number, side: 'heating' | 'cooling') => {
    const day = Math.floor(i / 24) * 24;
    const rows: Record<string, number[]> = {};
    for (const [id, z] of Object.entries(p.zones)) rows[ZONE_LABEL[id as ZoneId]] = MORNING.map((h) => z![side][day + h]!);
    rows.coil = MORNING.map((h) => p.coil[side][day + h]!);
    if (side === 'cooling') rows.latent = MORNING.map((h) => p.coolingLatent[day + h]!);
    rows.total = MORNING.map((h) => (side === 'heating' ? p.heating : p.coolingTotal)[day + h]!);
    return rows;
  };
  // Zone against zone: an hour when one zone heats while another cools.
  const zones = Object.values(p.zones);
  let zoneVsZone = 0;
  let coilVsZone = 0;
  for (let i = 0; i < 8760; i++) {
    const heats = zones.some((z) => z!.heating[i]! > 1);
    const cools = zones.some((z) => z!.cooling[i]! > 1);
    if (heats && cools) zoneVsZone++;
    else if (p.simultaneous[i]! > 1) coilVsZone++;
  }
  // Closure: components against totals, every hour.
  let closure = 0;
  for (let i = 0; i < 8760; i++) {
    const h = TERM_IDS.reduce((a, id) => a + p.components.heating[id][i]!, 0);
    const c = TERM_IDS.reduce((a, id) => a + p.components.cooling[id][i]!, 0);
    closure = Math.max(closure, Math.abs(h - p.heating[i]!), Math.abs(c - p.coolingSensible[i]!));
  }
  const s = surfaces(input.geometry, options.perimeterDepthM);
  const af: Record<string, number> = options.zones === 'five'
    ? { north: s.perimeterFloor / 4, east: s.perimeterFloor / 4, south: s.perimeterFloor / 4, west: s.perimeterFloor / 4, core: s.coreFloor }
    : { perimeter: s.perimeterFloor, core: s.coreFloor };
  // The owner's peak rule (R5, 18 Oct): the building's peak is the sum of
  // every zone (and the coil) at the ONE worst hour, never each zone's own
  // peak added up. Both are kept here so the report can show the difference.
  const total = (o: Record<string, number>) => Object.values(o).reduce((a, b) => a + b, 0);
  const yearMax = (a: ArrayLike<number>) => { let v = 0; for (let i = 0; i < a.length; i++) v = Math.max(v, a[i]!); return v; };
  const sumOfPeaks = (side: 'heating' | 'cooling') =>
    zones.reduce((a, z) => a + yearMax(z![side]), 0) + yearMax(p.coil[side]) + (side === 'cooling' ? yearMax(p.coolingLatent) : 0);
  return {
    heatingSumAtPeakW: total(heatSplit),
    coolingSumAtPeakW: total(coolSplit),
    heatingSumOfZonePeaksW: sumOfPeaks('heating'),
    coolingSumOfZonePeaksW: sumOfPeaks('cooling'),
    perimeterFloorShare: s.perimeterFloor / gfa,
    heatingAnnualKWhM2: m.heating.annual / 1000 / gfa,
    coolingAnnualKWhM2: m.cooling.annual / 1000 / gfa,
    heatingDesignW: m.heating.designDay!.value,
    heatingCoincidentW: m.heating.coincident.value,
    heatingPeakWhen: date(w, hi),
    heatingPeakDriver: driver(heatSplit),
    heatingPeakDriverPerM2: driver(heatSplit, af),
    heatingPeakSplitW: heatSplit,
    coolingDesignW: m.cooling.designDay?.value ?? NaN,
    coolingCoincidentW: m.cooling.coincident.value,
    coolingPeakWhen: date(w, ci),
    coolingPeakDriver: driver(coolSplit),
    coolingPeakDriverPerM2: driver(coolSplit, af),
    coolingPeakSplitW: coolSplit,
    heatingMorningW: morning(hi, 'heating'),
    coolingMorningW: morning(ci, 'cooling'),
    simultaneousHours: m.simultaneous.hours,
    simultaneousKWhM2: m.simultaneous.annual / 1000 / gfa,
    simultaneousMWh: m.simultaneous.annual / 1e6,
    zoneVsZoneHours: zoneVsZone,
    coilOnlyHours: coilVsZone,
    hrc: m.hrc ? { capacityW: m.hrc.capacity, fullHours: m.hrc.fullHours, eflh: m.hrc.equivalentFullLoadHours, recoveredMWh: m.hrc.recovered / 1e6 } : null,
    convergence: p.convergence,
    componentClosureW: closure,
  };
}

type Row = ReturnType<typeof analyse>;

const atlantaZip = resolve(import.meta.dirname, '../../data/validation/cache/ASHRAE901_epw.zip');
if (!existsSync(atlantaZip)) throw new Error(`${atlantaZip} is missing: run npm run validate:pnnl once to cache it.`);
const atlanta = parseEpw(new TextDecoder().decode(readZipEntry(new Uint8Array(readFileSync(atlantaZip)), (n) => n.includes('Atlanta'))), { source: 'upload' }).year!;
const weathers: Record<string, WeatherYear> = { 'Boston 2024 (ERA5)': boston2024(), 'Atlanta TMY3': atlanta };

const results: Record<string, Record<string, Row>> = {};
for (const [wName, w] of Object.entries(weathers)) {
  const design = designDays(base, w);
  results[wName] = {};
  for (const [cName, c] of Object.entries(cases)) results[wName]![cName] = analyse(c.input, c.options, w, design);
}

// ---- the report ----
const pct = (a: number, b: number) => `${a >= b ? '+' : '−'}${Math.abs((100 * (a - b)) / b).toFixed(0)}%`;
const L: string[] = [];
const B = results['Boston 2024 (ERA5)']!;
const A = results['Atlanta TMY3']!;
const [, TWO, F15, F20] = Object.keys(cases) as [string, string, string, string];
L.push(
  '# Five zones (a zone per face) — experiment (R5)',
  '',
  'Generated by `npm run experiment:five-zones`. The test office (250,003 ft², 12 storeys, HVAC 06:00–19:00, setback 60/85 °F, weekends set back). Not app behaviour: the app and the API run two zones.',
  '',
  '## In plain language',
  '',
  `- **Annual loads move a few per cent.** With the 2 h warm-up in both, splitting the perimeter ring into four faces changes annual heating by ${pct(B[F15]!.heatingAnnualKWhM2, B[TWO]!.heatingAnnualKWhM2)} in Boston and ${pct(A[F15]!.heatingAnnualKWhM2, A[TWO]!.heatingAnnualKWhM2)} in Atlanta, and annual cooling by ${pct(B[F15]!.coolingAnnualKWhM2, B[TWO]!.coolingAnnualKWhM2)} and ${pct(A[F15]!.coolingAnnualKWhM2, A[TWO]!.coolingAnnualKWhM2)}. Both go UP: the faces no longer share, so the sunny south no longer warms the shaded north for free, and the north's heating and the south's cooling both appear.`,
  `- **The coincident peaks hardly move**, because at a peak hour every zone is on the same side. Boston heating ${kBtuh(B[TWO]!.heatingCoincidentW).toFixed(0)} → ${kBtuh(B[F15]!.heatingCoincidentW).toFixed(0)} kBtu/h (${(B[TWO]!.heatingCoincidentW / B[TWO]!.heatingDesignW).toFixed(2)} → ${(B[F15]!.heatingCoincidentW / B[F15]!.heatingDesignW).toFixed(2)} × the design day), cooling ${tons(B[TWO]!.coolingCoincidentW).toFixed(0)} → ${tons(B[F15]!.coolingCoincidentW).toFixed(0)} tons (${(B[F15]!.coolingCoincidentW / B[F15]!.coolingDesignW).toFixed(2)} ×); Atlanta heating ${kBtuh(A[TWO]!.heatingCoincidentW).toFixed(0)} → ${kBtuh(A[F15]!.heatingCoincidentW).toFixed(0)} kBtu/h, cooling ${tons(A[TWO]!.coolingCoincidentW).toFixed(0)} → ${tons(A[F15]!.coolingCoincidentW).toFixed(0)} tons. The heating peak is still the Monday warm-up after the weekend setback, before sunrise; the faces differ then only by the weekend sun still in their mass (Boston's south zone needs ${(100 * (1 - B[F15]!.heatingPeakSplitW.south! / B[F15]!.heatingPeakSplitW.north!)).toFixed(0)}% less than the north). The design days do not change.`,
  `- **Which zone drives the peak**: in watts the core (half the floor) carries the most at every five-zone peak hour but one; per m² of its own floor, the ${B[F15]!.heatingPeakDriverPerM2} face drives the heating peak in Boston and the ${B[F15]!.coolingPeakDriverPerM2} face the cooling peak (${B[F15]!.coolingPeakWhen.slice(-5)}); in Atlanta the cooling peak (${A[F15]!.coolingPeakWhen.slice(-5)}) is driven by the ${A[F15]!.coolingPeakDriverPerM2} face per m².`,
  `- **Simultaneous heating and cooling rises** — the point of the split: north heating while south and core cool now counts. Boston ${B[TWO]!.simultaneousHours} → ${B[F15]!.simultaneousHours} h and ${B[TWO]!.simultaneousKWhM2.toFixed(2)} → ${B[F15]!.simultaneousKWhM2.toFixed(2)} kWh/m² (${pct(B[F15]!.simultaneousKWhM2, B[TWO]!.simultaneousKWhM2)}); Atlanta ${A[TWO]!.simultaneousHours} → ${A[F15]!.simultaneousHours} h and ${A[TWO]!.simultaneousKWhM2.toFixed(2)} → ${A[F15]!.simultaneousKWhM2.toFixed(2)} kWh/m² (${pct(A[F15]!.simultaneousKWhM2, A[TWO]!.simultaneousKWhM2)}). Two zones never had a zone heating while another cooled (only the outdoor-air coil against a zone); five zones do in ${B[F15]!.zoneVsZoneHours} h in Boston and ${A[F15]!.zoneVsZoneHours} h in Atlanta.`,
  `- **The suggested heat recovery chiller**: Boston ${B[TWO]!.hrc ? tons(B[TWO]!.hrc.capacityW).toFixed(1) : '—'} → ${B[F15]!.hrc ? tons(B[F15]!.hrc.capacityW).toFixed(1) : '—'} tons, recovering ${B[TWO]!.hrc?.recoveredMWh.toFixed(1)} → ${B[F15]!.hrc?.recoveredMWh.toFixed(1)} MWh a year; Atlanta ${A[TWO]!.hrc ? tons(A[TWO]!.hrc.capacityW).toFixed(1) : '—'} → ${A[F15]!.hrc ? tons(A[F15]!.hrc.capacityW).toFixed(1) : '—'} tons (the same size, more hours at it: ${A[TWO]!.hrc?.fullHours} → ${A[F15]!.hrc?.fullHours} h). It stays small against a ~${tons(B[F15]!.coolingDesignW).toFixed(0)}-ton cooling plant: in this office simultaneous load is a shoulder-season, low-load affair.`,
  `- **20 ft instead of 15 ft is second order** (perimeter ${(100 * B[F15]!.perimeterFloorShare).toFixed(0)}% → ${(100 * B[F20]!.perimeterFloorShare).toFixed(0)}% of the floor): annual heating ${pct(B[F20]!.heatingAnnualKWhM2, B[F15]!.heatingAnnualKWhM2)} and simultaneous energy ${pct(B[F20]!.simultaneousKWhM2, B[F15]!.simultaneousKWhM2)} in Boston; the heating peak ${pct(B[F20]!.heatingCoincidentW, B[F15]!.heatingCoincidentW)} (Boston) and ${pct(A[F20]!.heatingCoincidentW, A[F15]!.heatingCoincidentW)} (Atlanta, where it moves to the 04:00 warm-up start).`,
  '- **The solve converges every hour** (≤ ' + Math.max(...Object.values(B).concat(Object.values(A)).map((r) => r.convergence.maxSweeps)) + ' Gauss–Seidel sweeps, no hour left unconverged), and the components sum to the totals.',
  '',
);

for (const [wName, rows] of Object.entries(results)) {
  L.push(`## ${wName}`, '');
  L.push(
    '| Case | Perimeter floor | Annual heating | Annual cooling | Heating coincident (when) | ÷ design | Cooling coincident (when) | ÷ design |',
    '|---|--:|--:|--:|--:|--:|--:|--:|',
  );
  for (const [c, r] of Object.entries(rows)) {
    L.push(
      `| ${c} | ${(100 * r.perimeterFloorShare).toFixed(0)}% | ${r.heatingAnnualKWhM2.toFixed(1)} kWh/m² | ${r.coolingAnnualKWhM2.toFixed(1)} kWh/m² | ${kBtuh(r.heatingCoincidentW).toFixed(0)} kBtu/h (${kW(r.heatingCoincidentW).toFixed(0)} kW), ${r.heatingPeakWhen} | ${(r.heatingCoincidentW / r.heatingDesignW).toFixed(2)} | ${tons(r.coolingCoincidentW).toFixed(0)} tons (${kW(r.coolingCoincidentW).toFixed(0)} kW), ${r.coolingPeakWhen} | ${(r.coolingCoincidentW / r.coolingDesignW).toFixed(2)} |`,
    );
  }
  const any = Object.values(rows)[0]!;
  L.push('', `Design days (unchanged by the zoning): heating ${kBtuh(any.heatingDesignW).toFixed(0)} kBtu/h (${kW(any.heatingDesignW).toFixed(0)} kW), cooling ${tons(any.coolingDesignW).toFixed(0)} tons (${kW(any.coolingDesignW).toFixed(0)} kW).`, '');

  L.push('### Simultaneous heating and cooling, and the suggested HRC', '');
  L.push(
    '| Case | Simultaneous hours | of which a zone heats while another cools | Simultaneous energy | Suggested HRC | Hours at full capacity | HRC recovers |',
    '|---|--:|--:|--:|--:|--:|--:|',
  );
  for (const [c, r] of Object.entries(rows)) {
    const h = r.hrc;
    L.push(
      `| ${c} | ${r.simultaneousHours} h | ${r.zoneVsZoneHours} h | ${r.simultaneousKWhM2.toFixed(2)} kWh/m² (${r.simultaneousMWh.toFixed(1)} MWh) | ${h ? `${tons(h.capacityW).toFixed(1)} tons (${kW(h.capacityW).toFixed(0)} kW)` : '—'} | ${h ? h.fullHours : '—'} h | ${h ? `${h.recoveredMWh.toFixed(1)} MWh` : '—'} |`,
    );
  }
  L.push('', 'The rest of the simultaneous hours are the outdoor-air coil heating while a zone cools (or latent cooling against heating).', '');

  L.push('### The peak rule: the sum of the zones at the worst hour', '', 'The building\'s coincident peak is every zone plus the outdoor-air coil (and latent, for cooling) added at the ONE worst hour — five zones at 5 kBtu/h each at 06:00 make 25 kBtu/h. For contrast, the last columns add each zone\'s own peak, whenever it falls (a non-coincident sum, not used).', '');
  L.push('| Case | Heating peak | Σ zones + coil at that hour | Σ of each zone\'s own peak | Cooling peak | Σ zones + coil + latent at that hour | Σ of each zone\'s own peak |', '|---|--:|--:|--:|--:|--:|--:|');
  for (const [c, r] of Object.entries(rows)) {
    L.push(`| ${c} | ${kBtuh(r.heatingCoincidentW).toFixed(0)} kBtu/h | ${kBtuh(r.heatingSumAtPeakW).toFixed(0)} | ${kBtuh(r.heatingSumOfZonePeaksW).toFixed(0)} | ${tons(r.coolingCoincidentW).toFixed(1)} tons | ${tons(r.coolingSumAtPeakW).toFixed(1)} | ${tons(r.coolingSumOfZonePeaksW).toFixed(1)} |`);
  }
  L.push('');

  L.push('### The peak hours by zone', '', 'Heating at the coincident heating hour, kBtu/h; the zone with the most is bold, and the last column names the zone with the most per m² of its own floor:', '');
  const zoneCols = ['perimeter', 'north', 'east', 'south', 'west', 'core', 'coil'];
  L.push(`| Case | ${zoneCols.join(' | ')} | most per m² |`, `|---|${zoneCols.map(() => '--:').join('|')}|---|`);
  for (const [c, r] of Object.entries(rows)) {
    L.push(`| ${c} | ${zoneCols.map((k) => (k in r.heatingPeakSplitW ? (k === r.heatingPeakDriver ? `**${kBtuh(r.heatingPeakSplitW[k]!).toFixed(0)}**` : kBtuh(r.heatingPeakSplitW[k]!).toFixed(0)) : '')).join(' | ')} | ${r.heatingPeakDriverPerM2} |`);
  }
  L.push('', 'Cooling at the coincident cooling hour, tons:', '');
  const coolCols = [...zoneCols, 'latent'];
  L.push(`| Case | ${coolCols.join(' | ')} | most per m² |`, `|---|${coolCols.map(() => '--:').join('|')}|---|`);
  for (const [c, r] of Object.entries(rows)) {
    L.push(`| ${c} | ${coolCols.map((k) => (k in r.coolingPeakSplitW ? (k === r.coolingPeakDriver ? `**${tons(r.coolingPeakSplitW[k]!).toFixed(1)}**` : tons(r.coolingPeakSplitW[k]!).toFixed(1)) : '')).join(' | ')} | ${r.coolingPeakDriverPerM2} |`);
  }
  L.push('');

  L.push('### The warm-up morning by zone', '', 'The day of each coincident peak, hours 03–10 (the warm-up runs 04:00–06:00, outdoor air from 06:00). A cooling peak after 10:00 falls outside the window.', '');
  for (const side of ['heating', 'cooling'] as const) {
    for (const [c, r] of Object.entries(rows)) {
      const rowsBy = side === 'heating' ? r.heatingMorningW : r.coolingMorningW;
      const when = side === 'heating' ? r.heatingPeakWhen : r.coolingPeakWhen;
      const fmt = side === 'heating' ? (v: number) => kBtuh(v).toFixed(0) : (v: number) => tons(v).toFixed(1);
      L.push(`**${c}**, ${side} peak day (${when.slice(0, -6)}), ${side === 'heating' ? 'kBtu/h' : 'tons'}, hours starting 03:00 … 10:00:`, '');
      L.push(`| Zone | ${MORNING.map((h) => String(h).padStart(2, '0')).join(' | ')} |`, `|---|${MORNING.map(() => '--:').join('|')}|`);
      for (const [z, v] of Object.entries(rowsBy)) L.push(`| ${z === 'total' ? '**total**' : z} | ${v.map(fmt).join(' | ')} |`);
      L.push('');
    }
  }

  L.push('### Convergence and closure', '');
  L.push('| Case | Most sweeps in an hour | Hours not converged (1 mK) | Largest Σ interzone exchange | Largest components − total |', '|---|--:|--:|--:|--:|');
  for (const [c, r] of Object.entries(rows)) {
    L.push(`| ${c} | ${r.convergence.maxSweeps} | ${r.convergence.unconverged} | ${r.convergence.maxExchangeImbalance.toFixed(1)} W | ${r.componentClosureW.toExponential(1)} W |`);
  }
  L.push('');
}

L.push(
  '## How the five zones are built',
  '',
  '- **Floor**: today\'s perimeter/core split (a 15 ft or 20 ft ring on the rectangle with the implied perimeter and footprint, `geometry.ts`), the perimeter shared equally among the four faces — with equal faces and 45° mitred corners each trapezoid takes a quarter.',
  '- **Each face zone**: its own opaque wall to its own sol-air temperature, its windows, the sun through them, and the infiltration of its wall. Roof, ground, roof infiltration, people, lighting, equipment and outdoor air go to every zone by floor (= footprint) share, as today.',
  '- **Coupling**: each face ↔ core across a quarter of today\'s core interface; each face ↔ its two neighbours across the mitre, d·√2 × building height per corner; both at today\'s 3.85 W/m²K (two internal films, `INTERZONE_W_PER_M2K`). Air nodes coupled implicitly in each zone\'s own air temperature, neighbours iterated Gauss–Seidel to 1 mK.',
  '- **The coil and return air**: outdoor air brought to 55 °F at the coil as today; return air is the floor-weighted mean of the five zones.',
  '- **Unchanged**: term ids and the CSV columns (`interzone` is one term — each zone\'s exchange with all its neighbours), setpoints and schedules in every zone, the design days.',
  '',
);

writeFileSync(resolve(import.meta.dirname, '../../docs/experiments/five-zones.md'), L.join('\n') + '\n');
writeFileSync(resolve(import.meta.dirname, '../../docs/experiments/five-zones.json'), JSON.stringify(results, null, 2) + '\n');
console.log(L.join('\n'));
