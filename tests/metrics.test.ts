import { describe, expect, it } from 'vitest';

import { durationCurve, hrcAt, suggestHrc } from '../src/engine/hrc';
import { metrics } from '../src/engine/metrics';
import { designDays } from '../src/engine/rts/designDays';
import { run } from '../src/engine/run';
import { designDaySeries, typicalSeries } from '../src/engine/series';
import { typicalDays } from '../src/engine/typical';
import { boston2024, bostonOffice } from './helpers/fixtures';

const w = boston2024();
const input = bostonOffice();
const profile = run(input, w);
const design = designDays(input, w);
const m = metrics(profile, design, input.mix, input.geometry.gfa, '5A');

describe('HRC sizing: the largest rectangle under the duration curve', () => {
  it('picks the capacity where capacity × hours at full capacity is largest', () => {
    // 10 h at 100, 100 h at 50, 1,000 h at 5: rectangles 1,000, 5,500, 5,550.
    const s = [...new Array(10).fill(100), ...new Array(100).fill(50), ...new Array(1000).fill(5)];
    const best = suggestHrc(s)!;
    expect(best.capacity).toBe(5);
    expect(best.fullHours).toBe(1110);
    const at50 = hrcAt(s, 50);
    expect(at50.fullHours).toBe(110);
    expect(at50.recovered).toBe(110 * 50 + 1000 * 5);
    expect(at50.equivalentFullLoadHours).toBeCloseTo(210, 9);
  });

  it('is null when nothing is ever simultaneous, and the curve falls', () => {
    expect(suggestHrc(new Array(8760).fill(0))).toBeNull();
    const c = durationCurve(profile.simultaneous);
    for (let k = 1; k < c.length; k++) expect(c[k]!).toBeLessThanOrEqual(c[k - 1]!);
  });
});

describe('metrics (PLAN §7)', () => {
  it('headline heating is the design day; the 8760 maximum is the coincident peak', () => {
    expect(m.heating.peakBasis).toBe('design-day');
    expect(m.heating.peak).toBe(design.heating.load);
    expect(m.heating.coincident.value).toBe(Math.max(...profile.heating));
  });

  it('cooling is sized on the RTS design day now the Ch. 18 tables are in', () => {
    expect(design.cooling).not.toBeNull();
    expect(m.cooling.peakBasis).toBe('design-day');
  });

  it('full-load hours are annual ÷ the sizing peak', () => {
    expect(m.heating.equivalentFullLoadHours).toBeCloseTo(m.heating.annual / m.heating.peak, 9);
  });

  it('DHW has one peak for the year, and the load balance shares sum to one', () => {
    expect(m.dhw.peak.value).toBe(Math.max(...profile.dhw));
    expect(m.loadBalance.heating + m.loadBalance.cooling).toBeCloseTo(1, 12);
  });

  it('simultaneous hours and energy are the profile’s, and the HRC never exceeds the peak overlap', () => {
    expect(m.simultaneous.annual).toBeCloseTo(profile.simultaneous.reduce((a, b) => a + b, 0), 6);
    expect(m.hrc!.capacity).toBeLessThanOrEqual(Math.max(...profile.simultaneous));
    expect(m.hrc!.recovered).toBeLessThanOrEqual(m.simultaneous.annual + 1e-6);
  });

  it('carries the stock check for the zone', () => {
    expect(m.stock?.band).not.toBeNull();
  });
});

describe('chart series: Simple and Detailed', () => {
  it('a typical day is the hour-of-day mean of its month, weekdays and weekends apart', () => {
    const ones = new Array(8760).fill(1);
    expect(typicalDays(ones, 0, 'weekday')[3]![7]).toBe(1);
    const weekendsOnly = Array.from({ length: 8760 }, (_, i) => ((Math.floor(i / 24) % 7) >= 5 ? 2 : 0));
    expect(typicalDays(weekendsOnly, 0, 'weekend')[0]![12]).toBe(2);
    expect(typicalDays(weekendsOnly, 0, 'weekday')[0]![12]).toBe(0);
  });

  it('Detailed typical-day layers add up to the Simple totals', () => {
    const t = typicalSeries(profile, w.firstWeekday, 'weekday', 'detailed');
    for (const month of [0, 6]) {
      for (const h of [6, 14]) {
        const heat = Object.values(t.components!.heating).reduce((a, d) => a + d![month]![h]!, 0);
        const cool = Object.values(t.components!.cooling).reduce((a, d) => a + d![month]![h]!, 0);
        expect(heat).toBeCloseTo(t.heating[month]![h]!, 6);
        expect(cool).toBeCloseTo(t.cooling[month]![h]!, 6);
      }
    }
    expect(typicalSeries(profile, w.firstWeekday, 'weekday', 'simple').components).toBeUndefined();
  });

  it('the design-day heating layers add up, and DHW is the year’s peak day', () => {
    const d = designDaySeries(design, profile);
    const sum = Object.values(d.heating.components).reduce((a, c) => a + c![10]!, 0);
    expect(sum).toBeCloseTo(d.heating.total[10]!, 6);
    const cool = d.cooling!;
    const coolSum = Object.values(cool.components).reduce((a, c) => a + c![15]!, 0);
    expect(coolSum).toBeCloseTo(cool.total[15]!, 6);
    expect(Math.max(...d.dhw.hourly)).toBe(m.dhw.peak.value);
  });
});
