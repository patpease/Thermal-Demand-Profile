import { describe, expect, it } from 'vitest';

import { compute } from '../src/engine/compute';
import { fixed, profileCsv, termColumn, timestamp } from '../src/engine/csv';
import { TERM_IDS } from '../src/engine/simulate';
import { toDisplay } from '../src/model/units';
import { boston2024, bostonOffice } from './helpers/fixtures';

const input = bostonOffice();
const weather = boston2024();
const r = compute({ input, weather, zone: '5A', ddy: null, epw: null });
const csv = (units: 'IP' | 'SI', components = false) => profileCsv(input, weather, r.profile, r.design, r.metrics, { units, components, site: 'Boston, Massachusetts' });

const parse = (text: string) => {
  const lines = text.trimEnd().split('\n');
  const comments = lines.filter((l) => l.startsWith('#'));
  const [head, ...rows] = lines.filter((l) => !l.startsWith('#'));
  return { comments, head: head!.split(','), rows: rows.map((l) => l.split(',')) };
};

describe('fixed()', () => {
  it('formats by integer arithmetic, rounding half away from zero like Math.round', () => {
    expect(fixed(1.2345, 3)).toBe('1.235');
    expect(fixed(-0.0004, 3)).toBe('0.000');
    expect(fixed(-12.5, 1)).toBe('-12.5');
    expect(fixed(1000, 0)).toBe('1000');
    expect(fixed(0.05, 1)).toBe('0.1');
  });
});

describe('the 8760 CSV (PLAN §7)', () => {
  const ip = parse(csv('IP'));

  it('has the plan’s columns, units in every name', () => {
    expect(ip.head).toEqual([
      'hour',
      'timestamp',
      'dry_bulb_F',
      'rh_pct',
      'heating_kbtuh',
      'cooling_sensible_kbtuh',
      'cooling_latent_kbtuh',
      'cooling_total_kbtuh',
      'dhw_kbtuh',
      'simultaneous_kbtuh',
      'occupied',
    ]);
    expect(parse(csv('SI')).head).toContain('heating_kw');
    expect(parse(csv('SI')).head).toContain('dry_bulb_C');
  });

  it('has one row per hour, timestamps at the interval start', () => {
    expect(ip.rows).toHaveLength(8760);
    expect(ip.rows[0]!.slice(0, 2)).toEqual(['0', '01-01 00:00']);
    expect(ip.rows[8759]!.slice(0, 2)).toEqual(['8759', '12-31 23:00']);
    expect(timestamp(24 * 59)).toBe('03-01 00:00'); // never 29 February
  });

  it('opens with the tool, engine, mix, site, weather and units', () => {
    expect(ip.comments[0]).toMatch(/^# Thermal Demand Profile Studio v[\d.]+ \| engine [\d.]+ \| Medium or large office 100% \| Boston, Massachusetts \| Open-Meteo ERA5, 2024 \| IP$/);
    expect(ip.comments.join('\n')).toMatch(/local standard time \(UTC-05:00\)/);
  });

  it('carries no scope text and no balance point', () => {
    const text = csv('IP', true).toLowerCase();
    for (const word of ['not a', 'compliance', 'early-stage', 'limitation', 'balance point']) expect(text).not.toContain(word);
  });

  it('sums to the annual totals', () => {
    const col = (name: string) => ip.rows.reduce((a, row) => a + Number(row[ip.head.indexOf(name)]), 0);
    expect(col('heating_kbtuh') / 1000).toBeCloseTo(toDisplay('energy', r.metrics.heating.annual, 'IP'), 0);
    expect(col('cooling_total_kbtuh') / 1000).toBeCloseTo(toDisplay('energy', r.metrics.cooling.annual, 'IP'), 0);
    expect(col('dhw_kbtuh') / 1000).toBeCloseTo(toDisplay('energy', r.metrics.dhw.annual, 'IP'), 0);
  });

  it('component columns sum to the totals in every hour (rule 3)', () => {
    const c = parse(csv('SI', true));
    const at = (name: string) => c.head.indexOf(name);
    for (const i of [0, 2000, 4500, 8000]) {
      const row = c.rows[i]!.map(Number);
      const heat = TERM_IDS.reduce((a, id) => a + row[at(termColumn('heating', id, 'SI'))]!, 0);
      const cool = TERM_IDS.reduce((a, id) => a + row[at(termColumn('cooling', id, 'SI'))]!, 0);
      expect(heat).toBeCloseTo(row[at('heating_kw')]!, 2);
      expect(cool).toBeCloseTo(row[at('cooling_sensible_kw')]!, 2);
    }
  });

  it('is a function of its arguments: the same inputs give the same bytes', () => {
    expect(csv('IP', true)).toBe(csv('IP', true));
  });

  it('formats a run quickly (the API budget is 8 ms with the run, measured in CI from 08b)', () => {
    const t0 = performance.now();
    for (let k = 0; k < 5; k++) csv('IP');
    const ms = (performance.now() - t0) / 5;
    // A loose bound for the suite on any machine; the real budget is checked on the production build.
    expect(ms).toBeLessThan(80);
    console.log(`CSV formatting: ${ms.toFixed(1)} ms`);
  });
});

describe('the hot-loop formatters', () => {
  it('print exactly what fixed() prints', async () => {
    const { f1, f3 } = await import('../src/engine/csv');
    let x = 0.1234567;
    for (let k = 0; k < 20_000; k++) {
      x = (x * 9301 + 49297) % 233280;
      const v = (x / 233280 - 0.5) * 10 ** ((k % 7) - 1);
      expect(f3(v)).toBe(fixed(v, 3));
      expect(f1(v)).toBe(fixed(v, 1));
    }
  });
});
