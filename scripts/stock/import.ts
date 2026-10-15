/**
 * data/stock/ → src/model/generated/stock.ts.   npm run import:stock
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';

import { renderStock, stockTable } from './lib.ts';
import type { Vendored } from './lib.ts';

const root = resolve(import.meta.dirname, '../..');
const v: Vendored = {
  targets: JSON.parse(readFileSync(resolve(root, 'data/stock/targets.json'), 'utf8')),
  calibration: JSON.parse(readFileSync(resolve(root, 'data/stock/calibration.json'), 'utf8')),
};
const table = stockTable(v);
writeFileSync(resolve(root, 'src/model/generated/stock.ts'), renderStock(v, table));
const borrowed = Object.entries(table).flatMap(([t, zones]) => Object.entries(zones).filter(([, e]) => e.borrowedFrom).map(([z, e]) => `${t} ${z} ← ${e.borrowedFrom}`));
const noBand = Object.entries(table).flatMap(([t, zones]) => Object.entries(zones).filter(([, e]) => !e.band).map(([z]) => `${t} ${z}`));
console.log(`Wrote src/model/generated/stock.ts — ${Object.keys(table).length} types.`);
console.log(`Borrowed from a neighbouring zone (Thermal Network Studio's rule): ${borrowed.length ? borrowed.join(', ') : 'none'}`);
console.log(`No band (fewer than two vintages with enough models): ${noBand.length ? noBand.join(', ') : 'none'}`);
