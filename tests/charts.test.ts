import { describe, expect, it } from 'vitest';

import { HOURS_PER_YEAR } from '@peasestudio/weather';

import { layerPaint } from '../src/charts/ChartCard';
import { dailyPeaks, groupLayers, heatCells, monthlyTotals, niceTicks, sampledCurve, stackTops } from '../src/charts/data';
import { summaryRows } from '../src/charts/SummaryTable';
import { compute } from '../src/engine/compute';
import { designDaySeries, typicalSeries } from '../src/engine/series';
import { boston2024, bostonOffice } from './helpers/fixtures';

const weather = boston2024();
const r = compute({ input: bostonOffice(), weather, zone: '5A', ddy: null, epw: null });
const p = r.profile;
const sum = (a: ArrayLike<number>) => Array.from(a).reduce((x, y) => x + y, 0);

describe('chart data (phase 07)', () => {
  it('groups the design day’s terms into layers that sum to the total, every hour', () => {
    const s = designDaySeries(r.design, p);
    const layers = groupLayers(s.heating.components, 24);
    const tops = stackTops(layers, 24);
    for (let h = 0; h < 24; h++) expect(tops[tops.length - 1]![h]).toBeCloseTo(s.heating.total[h]!, 6);
    expect(layers.map((l) => l.id)).toEqual(expect.arrayContaining(['envelope', 'air']));
  });

  it('groups each typical month’s cooling terms, latent included, to the month’s total', () => {
    const t = typicalSeries(p, weather.firstWeekday, 'weekday', 'detailed');
    for (const m of [0, 6]) {
      const pick = Object.fromEntries(Object.entries(t.components!.cooling).map(([k, v]) => [k, v![m]!]));
      const tops = stackTops(groupLayers(pick, 24), 24);
      for (let h = 0; h < 24; h++) expect(tops[tops.length - 1]?.[h] ?? 0).toBeCloseTo(t.cooling[m]![h]!, 6);
    }
  });

  it('daily peaks are the days’ highest hours, and the year’s peak is among them', () => {
    const d = dailyPeaks(p);
    expect(d.heating).toHaveLength(365);
    expect(Math.max(...d.heating)).toBeCloseTo(r.metrics.heating.coincident.value, 6);
    expect(Math.max(...d.cooling)).toBeCloseTo(r.metrics.cooling.coincident.value, 6);
  });

  it('months add to the year', () => {
    const m = monthlyTotals(p);
    expect(sum(m.heating)).toBeCloseTo(r.metrics.heating.annual, 0);
    expect(sum(m.cooling)).toBeCloseTo(r.metrics.cooling.annual, 0);
    expect(sum(m.dhw)).toBeCloseTo(r.metrics.dhw.annual, 0);
  });

  it('the heat map marks simultaneous hours as simultaneous, and nothing else as it', () => {
    const { cells } = heatCells(p);
    expect(cells).toHaveLength(HOURS_PER_YEAR);
    expect(cells.filter((c) => c.kind === 'sim')).toHaveLength(r.metrics.simultaneous.hours);
    expect(cells.every((c) => c.bin >= 0 && c.bin < 5)).toBe(true);
  });

  it('the sampled duration curve keeps the peak and the last hour with load', () => {
    const c = sampledCurve(p.heating, 300);
    expect(c.values[0]!.value).toBeCloseTo(r.metrics.heating.coincident.value, 6);
    expect(c.values[c.values.length - 1]!.hour).toBe(c.hours - 1);
    expect(c.values.length).toBeLessThanOrEqual(302);
  });

  it('ticks are clean and reach the maximum', () => {
    expect(niceTicks(5060, 3)).toEqual([0, 2000, 4000, 6000]);
    expect(niceTicks(8.52, 4)).toEqual([0, 2.5, 5, 7.5, 10]);
    expect(niceTicks(0)).toEqual([0, 1]);
  });

  it('spreads layer steps across the ramp: two layers take its ends', () => {
    expect([layerPaint('heat', 0, 2), layerPaint('heat', 1, 2)]).toEqual(['heat-1', 'heat-6']);
    expect(Array.from({ length: 6 }, (_, k) => layerPaint('cool', k, 6))).toEqual(['cool-1', 'cool-2', 'cool-3', 'cool-4', 'cool-5', 'cool-6']);
  });
});

describe('the summary table (rules 5 and 6)', () => {
  const rows = summaryRows(r.metrics, false, 'IP');
  const row = (name: string) => rows.find((x) => x[0] === name)!;

  it('leads with the design-day peak and gives the coincident peak its own row', () => {
    expect(rows[0]![0]).toBe('Design-day peak');
    expect(rows[0]![2]).toBe('awaiting tables');
    expect(rows[1]![0]).toBe('Coincident peak');
  });

  it('puts hot water in the heating column with cooling blank, and process cooling as a dash', () => {
    expect(row('Domestic hot water peak')[1]).toMatch(/kBtu\/h/);
    expect(row('Domestic hot water peak')[2]).toBe('');
    expect(row('Process cooling')[1]).toBe('');
    expect(row('Process cooling')[2]).toBe('—');
  });

  it('prints in one unit system at a time', () => {
    const si = summaryRows(r.metrics, false, 'SI').flat().join(' ');
    expect(si).not.toMatch(/Btu|ft²|tons|°F/);
    const ip = rows.flat().join(' ');
    expect(ip).not.toMatch(/\bkW\b|m²|MWh|°C/);
  });
});

describe('chart exports', () => {
  it('carry one footer line, the mark, no style attribute, and no scope text', async () => {
    const { composeChartSvg, exportFooter } = await import('../src/charts/exportChart');
    const date = new Date(2026, 9, 16);
    const { svg } = composeChartSvg({
      chart: '<svg width="10" height="10"><path fill="#000" d="M0 0h1"/></svg>',
      chartHeight: 10,
      title: 'The year',
      subtitle: 'Example values · Office',
      legend: [
        { label: 'Heating', colour: '#992E01', opacity: 1, key: 'rect' },
        { label: 'Cooling', colour: '#26679E', opacity: 1, key: 'rect' },
      ],
      ink: '#0C2A24',
      muted: '#5B6E66',
      rule: '#CBD3CB',
      date,
      fonts: {},
    });
    expect(svg).toContain(exportFooter(date));
    expect(exportFooter(date)).toBe('Thermal Demand Profile Studio · thermaldemand.peasestudio.com · October 2026');
    expect(svg).toContain('rx="15"'); // the mark's tile
    expect(svg).not.toMatch(/\sstyle="/);
    for (const word of ['not a', 'compliance', 'early-stage', 'limitation']) expect(svg.toLowerCase()).not.toContain(word);
  });
});

describe('frequency bins and the zoomed year (phase 07 follow-up)', () => {
  it('counts every hour with load in exactly one bin of its share of the peak', async () => {
    const { loadBins } = await import('../src/charts/data');
    for (const s of [p.heating, p.coolingTotal, p.simultaneous]) {
      const { peak, bins } = loadBins(s);
      expect(bins).toHaveLength(10);
      expect(bins.reduce((a, b) => a + b.hours, 0)).toBe(Array.from(s).filter((v) => v > 1).length);
      expect(peak).toBeCloseTo(Math.max(...s), 9);
      // The peak hour itself sits in the last bin, never past it.
      expect(bins[9]!.hours).toBeGreaterThan(0);
    }
    expect(loadBins(new Float64Array(24)).bins.every((b) => b.hours === 0)).toBe(true);
  });

  it('widens a click-sized drag to two days and keeps a window inside the year', async () => {
    const { zoomWindow } = await import('../src/charts/data');
    expect(zoomWindow(40.2, 40.6)).toEqual({ from: 40, to: 42 });
    expect(zoomWindow(100, 30)).toEqual({ from: 30, to: 100 });
    expect(zoomWindow(-5, 0.5)).toEqual({ from: 0, to: 2 });
    expect(zoomWindow(364.6, 364.9)).toEqual({ from: 363, to: 365 });
  });

  it('a day’s detail is the profile’s own hours, and its energy their sum', async () => {
    const { dayDetail } = await import('../src/charts/data');
    const d = dayDetail(p, 20);
    expect(d.heating).toEqual(Array.from(p.heating.slice(480, 504)));
    expect(d.energy.dhw).toBeCloseTo(sum(p.dhw.slice(480, 504)), 6);
  });
});

describe('the year carries hot water (R10)', () => {
  it('gives each day its hot water peak beside heating and cooling', async () => {
    const { dailyPeaks } = await import('../src/charts/data');
    const { run } = await import('../src/engine/run');
    const { boston2024, bostonOffice } = await import('./helpers/fixtures');
    const p = run(bostonOffice(), boston2024());
    const d = dailyPeaks(p);
    expect(d.dhw).toHaveLength(365);
    expect(Math.max(...d.dhw)).toBeCloseTo(Math.max(...p.dhw), 9);
  });
});
