/**
 * The commercial hot water default from PNNL's 90.1-2019 prototypes (owner,
 * 17 Oct 2026): the generated table is what the importer makes of the
 * committed CSV, and the defaults take it — residential and the supermarket
 * keep the stock.
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

import { dhwDefault, typeDefaults } from '../src/model/defaults';
import { DHW_PNNL } from '../src/model/generated/dhwPnnl';
import { STOCK } from '../src/model/generated/stock';
import { ZONES } from '../src/model/zones';
import { dhwFromTable, dhwTable, parseCsv, renderDhwPnnl, toCsv, TYPE_PROTOTYPES, ZONE_CITIES } from '../scripts/dhw/lib';

const root = resolve(import.meta.dirname, '..');
const csv = readFileSync(resolve(root, 'data/dhw/pnnl-dhw.csv'), 'utf8');
const rows = parseCsv(csv);

describe('the PNNL hot water table', () => {
  it('is what the importer makes of data/dhw/pnnl-dhw.csv (run npm run import:dhw)', () => {
    const { table, missing } = dhwTable(rows);
    expect(JSON.parse(JSON.stringify(table))).toEqual(JSON.parse(JSON.stringify(DHW_PNNL)));
    expect(readFileSync(resolve(root, 'src/model/generated/dhwPnnl.ts'), 'utf8')).toBe(renderDhwPnnl(table, missing));
  });

  it('round-trips the CSV, and its intensity column is delivered ÷ total area', () => {
    expect(toCsv(rows)).toBe(csv);
    for (const line of csv.trim().split('\n').slice(1)) {
      const c = line.split(',');
      expect(Number(c[7])).toBeCloseTo(Number(c[6]) / Number(c[3]), 3);
    }
  });

  it('has every mapped prototype in every zone, at the zone’s city', () => {
    for (const prototypes of Object.values(TYPE_PROTOTYPES)) {
      for (const p of prototypes) {
        for (const z of ZONES) expect(rows.filter((r) => r.prototype === p && r.zone === z && r.city === ZONE_CITIES[z])).toHaveLength(1);
      }
    }
  });

  it('combines two prototypes floor-area-weighted (Σ kWh ÷ Σ m²)', () => {
    const med = rows.find((r) => r.prototype === 'OfficeMedium' && r.zone === '5A')!;
    const large = rows.find((r) => r.prototype === 'OfficeLarge' && r.zone === '5A')!;
    const expected = (med.deliveredKWh + large.deliveredKWh) / (med.totalArea + large.totalArea);
    expect(DHW_PNNL['office-large']!['5A']!.kWhPerM2).toBe(Number(expected.toPrecision(4)));
  });
});

describe('the hot water default', () => {
  it('standalone retail and warehouse are no longer zero', () => {
    for (const id of ['retail-standalone', 'warehouse'] as const) {
      for (const z of ZONES) {
        expect(STOCK[id][z].dhw).toBe(0);
        const d = typeDefaults(id, z);
        expect(d.params.dhw.annualKWhPerM2).toBeGreaterThan(0);
        expect(d.params.dhw.annualKWhPerM2).toBe(DHW_PNNL[id]![z]!.kWhPerM2);
        expect(d.sources['dhw.annualKWhPerM2']).toMatch(/^PNNL ASHRAE 90\.1-2019 .* prototype, .* \(zone \w+\): water heater delivered \(use side\)$/);
      }
    }
  });

  it('names both prototypes, the city and the zone', () => {
    expect(dhwDefault('office-large', '5A').source).toBe('PNNL ASHRAE 90.1-2019 Medium Office + Large Office prototypes, floor-area-weighted, Buffalo (zone 5A): water heater delivered (use side)');
    expect(dhwDefault('retail-standalone', '3A').source).toBe('PNNL ASHRAE 90.1-2019 Stand-alone Retail prototype, Atlanta (zone 3A): water heater delivered (use side)');
  });

  it('residential types and the supermarket keep the stock, unchanged', () => {
    for (const id of ['single-family', 'small-multifamily', 'large-multifamily', 'supermarket'] as const) {
      expect(DHW_PNNL[id]).toBeUndefined();
      for (const z of ZONES) {
        const d = typeDefaults(id, z);
        expect(d.params.dhw.annualKWhPerM2).toBe(STOCK[id][z].dhw);
        expect(d.sources['dhw.annualKWhPerM2']).toMatch(/^ComStock 2025 Release 3/);
      }
    }
    expect(typeDefaults('supermarket', '5A').sources['dhw.annualKWhPerM2']).toMatch(/PNNL publishes no prototype for this type/);
    expect(typeDefaults('single-family', '5A').sources['dhw.annualKWhPerM2']).not.toMatch(/PNNL/);
  });
});

describe('reading PNNL’s output', () => {
  const tbl = (name: string, rows: readonly (readonly (string | number)[])[]) =>
    `<!-- FullName:${name}-->\n<table border="1">\n${rows.map((r) => `<tr>${r.map((c) => `<td>${c}</td>`).join('')}</tr>`).join('\n')}\n</table>\n`;
  const col = ['', 'WATER HEATER TOTAL DEMAND HEAT TRANSFER ENERGY [J]', 'WATER HEATER USE SIDE HEAT TRANSFER ENERGY [J]'];
  const heater = (name: string, demand: number, use: number) => tbl(`WaterHeaterReportMonthly_${name}_Custom Monthly Report`, [col, ['January', 0, 0], ['Annual Sum or Average', demand, use]]);
  const page = (zone: string, ...heaters: string[]) =>
    [
      `<p>Report:<b> NAMEHOLDERMONTHLYSUMMARY CLIMATEZONE ${zone}</b></p>`,
      tbl('Annual Building Utility Performance Summary_Entire Facility_Building Area', [['', 'Area [m2]'], ['Total Building Area', 1000], ['Net Conditioned Building Area', 900], ['Unconditioned Building Area', 100]]),
      ...heaters,
    ].join('\n');

  it('sums every service water heater’s use side, leaves out the hospital’s heat-recovery tank', () => {
    const r = dhwFromTable('Hospital', 'Buffalo', page('5A', heater('SWHSYS1 WATER HEATER', 4e10, -3.6e10), heater('SWH BOOSTER E WATER HEATER', 8e9, -7.2e9), heater('DUMMY WATER HEATER', -2e6, -3e12)))!;
    expect(r).toMatchObject({ zone: '5A', totalArea: 1000, conditionedArea: 900, waterHeaters: 2 });
    expect(r.deliveredKWh).toBeCloseTo((3.6e10 + 7.2e9) / 3.6e6, 6);
  });

  it('skips zones the tool does not carry and refuses a city in the wrong zone or an unknown heater', () => {
    expect(dhwFromTable('Warehouse', 'PortAngeles', page('5C', heater('SWHSYS1 WATER HEATER', 1, -1)))).toBeNull();
    expect(() => dhwFromTable('Warehouse', 'Denver', page('5A', heater('SWHSYS1 WATER HEATER', 1, -1)))).toThrow(/Denver is zone 5A/);
    expect(() => dhwFromTable('Warehouse', 'Buffalo', page('5A', heater('MYSTERY TANK', 1, -1)))).toThrow(/MYSTERY TANK/);
    expect(() => dhwFromTable('Warehouse', 'Buffalo', page('5A'))).toThrow(/no WaterHeaterReportMonthly/);
  });
});
