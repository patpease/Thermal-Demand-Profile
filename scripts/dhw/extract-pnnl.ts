/**
 * PNNL's 90.1-2019 prototype packages → data/dhw/pnnl-dhw.csv.
 *
 *   npm run dhw:extract-pnnl            download (once, cached), read, write
 *   npm run dhw:extract-pnnl -- --fresh re-download the packages
 *
 * Each ASHRAE901_<Prototype>_STD2019.zip from energycodes.gov is cached in
 * data/validation/cache/ (gitignored; the PNNL check shares it). For every
 * prototype × climate city the published `.table.htm` gives the building's
 * floor areas and every water heater's annual use-side heat transfer; the
 * pure half is scripts/dhw/lib.ts. Then run `npm run import:dhw`.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';

import { readZipEntry, zipEntries } from '../validate/zip.ts';
import { dhwFromTable, packageUrl, PNNL_PROTOTYPES, toCsv } from './lib.ts';
import type { DhwRow } from './lib.ts';

const root = resolve(import.meta.dirname, '../..');
const cache = resolve(root, 'data/validation/cache');
const fresh = process.argv.includes('--fresh');
mkdirSync(cache, { recursive: true });
mkdirSync(resolve(root, 'data/dhw'), { recursive: true });

async function cached(name: string, url: string): Promise<Uint8Array> {
  const file = resolve(cache, name);
  if (!fresh && existsSync(file)) return new Uint8Array(readFileSync(file));
  const response = await fetch(url, { headers: { 'User-Agent': 'thermal-demand-profile-studio dhw import (github.com/patpease)' } });
  if (!response.ok) throw new Error(`${response.status} for ${url}`);
  const bytes = new Uint8Array(await response.arrayBuffer());
  writeFileSync(file, bytes);
  console.log(`fetched ${name} (${Math.round(bytes.length / 1024)} KB)`);
  return bytes;
}

const rows: DhwRow[] = [];
for (const prototype of PNNL_PROTOTYPES) {
  const zip = await cached(`ASHRAE901_${prototype}_STD2019.zip`, packageUrl(prototype));
  const prefix = `ASHRAE901_${prototype}_STD2019_`;
  const tables = zipEntries(zip).filter((n) => n.startsWith(prefix) && n.endsWith('.table.htm'));
  if (tables.length === 0) throw new Error(`${prototype}: no .table.htm in the package`);
  let read = 0;
  for (const name of tables) {
    const city = name.slice(prefix.length, -'.table.htm'.length);
    const row = dhwFromTable(prototype, city, new TextDecoder('latin1').decode(readZipEntry(zip, (n) => n === name)));
    if (!row) continue;
    rows.push(row);
    read++;
  }
  console.log(`${prototype}: ${read} cities of ${tables.length}`);
}
rows.sort((a, b) => PNNL_PROTOTYPES.indexOf(a.prototype) - PNNL_PROTOTYPES.indexOf(b.prototype) || a.zone.localeCompare(b.zone, 'en', { numeric: true }));
writeFileSync(resolve(root, 'data/dhw/pnnl-dhw.csv'), toCsv(rows));
console.log(`Wrote data/dhw/pnnl-dhw.csv — ${rows.length} rows. Next: npm run import:dhw`);
