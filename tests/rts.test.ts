import { describe, expect, it } from 'vitest';

import { HOURS_PER_YEAR, humidityRatioFromWetBulb, MONTH_START_DAY, wetBulb } from '@peasestudio/weather';
import type { DdyFile, WeatherYear } from '@peasestudio/weather';

import { surfaces } from '../src/engine/geometry';
import { airMass, clearSky, DAILY_RANGE_FRACTION, designDryBulbs, extraterrestrial, fitTaus } from '../src/engine/rts/clearSky';
import { resolveDesignConditions } from '../src/engine/rts/conditions';
import { designCooling, periodic } from '../src/engine/rts/cooling';
import { designDays } from '../src/engine/rts/designDays';
import { checkTables, TableError } from '../src/engine/rts/tables';
import type { RtsTables } from '../src/engine/rts/tables';
import { sunPosition } from '../src/engine/solar';
import { boston2024, bostonOffice } from './helpers/fixtures';

const w = boston2024();
const input = bostonOffice();

/** SYNTHETIC tables: they test the method's arithmetic, not ASHRAE's numbers. */
const decay = (k: number) => {
  const raw = Array.from({ length: 24 }, (_, j) => Math.exp(-k * j));
  const sum = raw.reduce((a, b) => a + b, 0);
  return raw.map((v) => v / sum);
};
const identity = Array.from({ length: 24 }, (_, j) => (j === 0 ? 1 : 0));
const synthetic = (series: number[], radiant = 0.5): RtsTables => {
  const pair = { solar: series, nonsolar: series };
  const byCarpet = <T,>(v: T) => ({ carpet: v, 'no-carpet': v });
  const byClass = <T,>(v: T) => ({ light: v, medium: v, heavy: v });
  return {
    source: 'synthetic test series',
    cts: { wall: series, roof: series },
    exterior: byClass(byCarpet({ 10: pair, 50: pair, 90: pair })),
    interior: byClass(byCarpet(series)),
    radiant: { people: radiant, lighting: radiant, equipment: radiant, wallConduction: radiant, roofConduction: radiant, window: { shgcAbove05: radiant, otherwise: radiant }, solarBeam: 1 },
  };
};

describe('ASHRAE clear sky (Ch. 14)', () => {
  it('extraterrestrial irradiance peaks in early January', () => {
    expect(extraterrestrial(3)).toBeCloseTo(1367 * 1.033, 6);
    expect(extraterrestrial(185)).toBeLessThan(extraterrestrial(3));
  });

  it('air mass is about one overhead and grows toward the horizon', () => {
    expect(airMass(Math.PI / 2)).toBeCloseTo(1, 3);
    expect(airMass((10 * Math.PI) / 180)).toBeGreaterThan(5);
  });

  it('a hazier sky gives less beam and none with the sun down', () => {
    const alt = Math.PI / 4;
    expect(clearSky(172, alt, { taub: 0.6, taud: 2.2 }).dni).toBeLessThan(clearSky(172, alt, { taub: 0.4, taud: 2.2 }).dni);
    expect(clearSky(172, -0.1, { taub: 0.4, taud: 2.2 })).toEqual({ dni: 0, dhi: 0 });
  });

  it('fits back the taus it was given', () => {
    const truth = { taub: 0.45, taud: 2.3 };
    const dni = new Array<number>(HOURS_PER_YEAR).fill(0);
    const dhi = new Array<number>(HOURS_PER_YEAR).fill(0);
    const ghi = new Array<number>(HOURS_PER_YEAR).fill(0);
    for (let i = 0; i < HOURS_PER_YEAR; i++) {
      const n = Math.floor(i / 24) + 1;
      const sun = sunPosition(n, (i % 24) + 0.5, w.site.latitude, w.site.longitude, w.site.standardOffsetHours);
      const c = clearSky(n, sun.altitude, truth);
      dni[i] = c.dni;
      dhi[i] = c.dhi;
      ghi[i] = c.dni * Math.max(0, sun.up) + c.dhi;
    }
    const fitted = fitTaus({ ...w, dniWm2: dni, dhiWm2: dhi, ghiWm2: ghi } as WeatherYear, 7);
    expect(fitted.taub).toBeCloseTo(truth.taub, 2);
    expect(fitted.taud).toBeCloseTo(truth.taud, 1);
  });

  it('the design-day profile hits the maximum mid-afternoon and the minimum at dawn', () => {
    const t = designDryBulbs(33, 10);
    expect(Math.max(...t)).toBe(33);
    expect(Math.min(...t)).toBe(23);
    expect(DAILY_RANGE_FRACTION.indexOf(1)).toBe(4); // the hour ending 05:00
  });
});

describe('psychrometrics for the design condition', () => {
  it('humidity ratio from a wet bulb inverts the wet bulb', () => {
    const p = 101325;
    const W = humidityRatioFromWetBulb(32.8, 22.9, p);
    expect(wetBulb(32.8, W, p)).toBeCloseTo(22.9, 3);
  });
});

describe('the RTS method (synthetic tables)', () => {
  const s = surfaces(input.geometry);
  const conditions = resolveDesignConditions(w);

  it('a periodic convolution keeps the day’s total', () => {
    const day = Array.from({ length: 24 }, (_, h) => Math.sin(h) + 2);
    const total = day.reduce((a, b) => a + b, 0);
    expect(periodic(day, decay(0.3)).reduce((a, b) => a + b, 0)).toBeCloseTo(total, 9);
    expect(periodic(day, identity)).toEqual(day);
  });

  it('every month’s components sum to its sensible load, hour by hour', () => {
    const c = designCooling(input, s, w.site, conditions, synthetic(decay(0.4)), { densityRatio: 1 });
    for (const m of c.months) {
      for (let h = 0; h < 24; h++) {
        const sum = Object.values(m.components).reduce((a, x) => a + x![h]!, 0);
        expect(sum).toBeCloseTo(m.sensible[h]!, 6);
      }
    }
  });

  it('time series only move heat in time: a day’s load equals its gain', () => {
    const fast = designCooling(input, s, w.site, conditions, synthetic(identity), { densityRatio: 1 });
    const slow = designCooling(input, s, w.site, conditions, synthetic(decay(0.15)), { densityRatio: 1 });
    // On the zones' own loads, before a reheating zone is set to zero (R14):
    // that clipping is not linear, the time series are.
    const block = (m: (typeof fast.months)[number]) => m.zones.perimeter.map((v, h) => v + m.zones.core[h]! + m.zones.coil[h]!);
    for (let k = 0; k < fast.months.length; k++) {
      const sum = (a: readonly number[]) => a.reduce((x, y) => x + y, 0);
      expect(sum(block(slow.months[k]!))).toBeCloseTo(sum(block(fast.months[k]!)), 3);
      // ...and spread it: the delayed peak is no higher.
      expect(Math.max(...block(slow.months[k]!))).toBeLessThanOrEqual(Math.max(...block(fast.months[k]!)) + 1e-6);
    }
  });

  it('reports May–October and picks the month with the highest peak', () => {
    const c = designCooling(input, s, w.site, conditions, synthetic(decay(0.4)), { densityRatio: 1 });
    expect(c.months.map((m) => m.month)).toEqual([5, 6, 7, 8, 9, 10]);
    expect(c.worst.peak).toBe(Math.max(...c.months.map((m) => m.peak)));
    expect(c.worst.peakHour).toBeGreaterThan(8);
  });

  it('refuses tables that do not sum to one or name no source', () => {
    expect(() => checkTables(synthetic(decay(0.4).map((v) => v * 0.9)))).toThrow(TableError);
    expect(() => checkTables({ ...synthetic(identity), source: '' })).toThrow(/source/);
  });
});

describe('the heating design day (ASHRAE steady state)', () => {
  it('is U·A·Δt plus air at the 99.6% dry bulb, with no credit for sun or gains, flat all day', () => {
    const d = designDays(input, w);
    const h = d.heating;
    const s = surfaces(input.geometry);
    const dt = h.indoor - h.outdoor;
    const wallOpaque = s.wallOpaque.N * 4;
    expect(h.components.walls).toBeCloseTo(input.envelope.uWall * wallOpaque * dt, 6);
    expect(h.components.solar ?? 0).toBe(0);
    expect(h.components.people ?? 0).toBe(0);
    expect(new Set(h.hourly).size).toBe(1);
    expect(h.load).toBeCloseTo(Object.values(h.components).reduce((a, b) => a + b!, 0), 6);
    expect(h.slab).toBe('u-to-ground');
  });

  it('takes the slab by its edge F-factor when one is given', () => {
    const f = designDays({ ...input, envelope: { ...input.envelope, slabEdgeF: 1.2 } }, w).heating;
    const s = surfaces(input.geometry);
    expect(f.components.ground).toBeCloseTo(1.2 * s.perimeterLength * (f.indoor - f.outdoor), 6);
    expect(f.slab).toBe('f-factor');
  });
});

describe('design conditions and the missing tables', () => {
  it('cooling runs on the Ch. 18 tables, and waits when handed none', () => {
    const d = designDays(input, w);
    expect(d.coolingStatus).toBe('ok');
    expect(d.cooling!.tablesSource).toMatch(/Tables 19 and 20/);
    expect(designDays(input, w, { tables: null }).coolingStatus).toBe('awaiting-tables');
  });

  it('labels derived conditions as derived, and lets a DDY win', () => {
    const derived = resolveDesignConditions(w);
    expect(derived.heating.basis).toMatch(/derived/i);
    expect(derived.heating.basis).not.toMatch(/ASHRAE/);
    expect(derived.cooling[0]!.tauBasis).toMatch(/derived/);
    const july = { name: 'Test July .4% Condns DB=>MCWB', month: 7, day: 21, maxDryBulb: 35, dailyRange: 8, wetBulb: 24.3, pressurePa: 101281, windMs: 4.3, taub: 0.463, taud: 2.248 };
    const ddy: DdyFile = {
      heating996: { ...july, name: 'Test Ann Htg 99.6% Condns DB', month: 1, maxDryBulb: -13.1, dailyRange: 0, wetBulb: -13.1, taub: null, taud: null },
      heating99: null,
      coolingAnnual: {},
      coolingMonthly: { '0.4': [null, null, null, null, null, null, july, null, null, null, null, null] },
      all: [],
      problems: [],
    };
    const fromDdy = resolveDesignConditions(w, { ddy });
    expect(fromDdy.heating.dryBulb).toBe(-13.1);
    expect(fromDdy.heating.basis).toMatch(/DDY/);
    const jul = fromDdy.cooling.find((c) => c.month === 7)!;
    expect(jul).toMatchObject({ maxDryBulb: 35, taus: { taub: 0.463, taud: 2.248 } });
    expect(fromDdy.cooling.find((c) => c.month === 6)!.basis).toMatch(/Derived/i);
    expect(MONTH_START_DAY[6]! + 21).toBe(202); // 21 July
  });
});
