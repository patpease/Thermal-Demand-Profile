/**
 * data/dhw/pnnl-dhw.csv → src/model/generated/dhwPnnl.ts.   npm run import:dhw
 *
 * The type → prototype mapping (owner, 17 Oct 2026) is TYPE_PROTOTYPES in
 * ./lib.ts: PNNL's prototype names as energycodes.gov's "Prototype Building
 * Models" Table 1 lists them; two prototypes for one type are combined
 * floor-area-weighted (Σ kWh ÷ Σ m²). The supermarket has no PNNL
 * prototype and keeps ComStock; residential types keep ResStock.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';

import { dhwTable, parseCsv, renderDhwPnnl } from './lib.ts';

const root = resolve(import.meta.dirname, '../..');
const rows = parseCsv(readFileSync(resolve(root, 'data/dhw/pnnl-dhw.csv'), 'utf8'));
const { table, missing } = dhwTable(rows);
writeFileSync(resolve(root, 'src/model/generated/dhwPnnl.ts'), renderDhwPnnl(table, missing));
console.log(`Wrote src/model/generated/dhwPnnl.ts — ${Object.keys(table).length} types from ${rows.length} rows.`);
console.log(`Missing from PNNL's files (ComStock kept): ${missing.length ? missing.join(', ') : 'none'}`);
