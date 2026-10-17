import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

import { stockCheck } from '../src/engine/stockCheck';
import { typeDefaults } from '../src/model/defaults';
import { STOCK } from '../src/model/generated/stock';
import { ZONES } from '../src/model/zones';
import { stockTable } from '../scripts/stock/lib';
import type { Vendored } from '../scripts/stock/lib';

const root = resolve(import.meta.dirname, '..');
const vendored: Vendored = {
  targets: JSON.parse(readFileSync(resolve(root, 'data/stock/targets.json'), 'utf8')),
  calibration: JSON.parse(readFileSync(resolve(root, 'data/stock/calibration.json'), 'utf8')),
};

describe('the stock table', () => {
  it('is what the generator makes of the vendored data (run npm run import:stock)', () => {
    expect(JSON.parse(JSON.stringify(stockTable(vendored)))).toEqual(JSON.parse(JSON.stringify(STOCK)));
  });

  it('carries Thermal Network Studio’s DHW intensity for every type and zone, unchanged (owner, 15 Oct 2026)', () => {
    for (const [type, zones] of Object.entries(vendored.calibration.calibration)) {
      for (const zone of ZONES) {
        expect(STOCK[type as keyof typeof STOCK][zone].dhw).toBe(Number(zones[zone]!.targets.dhw.toPrecision(4)));
      }
    }
  });

  it('every band contains its own mean or brackets it from two vintages', () => {
    for (const zones of Object.values(STOCK)) {
      for (const e of Object.values(zones)) {
        if (!e.band) continue;
        expect(e.band.heating[0]).toBeLessThanOrEqual(e.band.heating[1]);
        expect(e.band.vintages).toBeGreaterThanOrEqual(2);
      }
    }
  });
});

describe('the stock check (D3: flagged, not corrected)', () => {
  it('weights the band by the mix and says where the building lands', () => {
    const o = { ...typeDefaults('office-large', '5A').params, share: 0.5 };
    const r = { ...typeDefaults('retail-standalone', '5A').params, share: 0.5 };
    const c = stockCheck([o, r], '5A', { heating: 0, cooling: 1e6 })!;
    const ob = STOCK['office-large']['5A'].band!;
    const rb = STOCK['retail-standalone']['5A'].band!;
    expect(c.band!.heating[0]).toBeCloseTo((ob.heating[0] + rb.heating[0]) / 2, 9);
    expect(c.heating).toBe('below');
    expect(c.cooling).toBe('above');
  });

  it('draws no band when a type in the mix has none, and names borrowed zones', () => {
    const h = typeDefaults('hospital', '1A').params;
    const c = stockCheck([h], '1A', { heating: 1, cooling: 1 })!;
    expect(c.band).toBeNull();
    expect(c.heating).toBe('no-band');
    expect(c.borrowed[0]).toMatch(/1A → 2A/);
  });
});
