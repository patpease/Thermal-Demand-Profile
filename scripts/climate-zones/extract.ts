/**
 * PNNL's ClimateZones.dbf → data/climate-zones/counties.csv.
 *   npm run climate-zones:extract -- path/to/ClimateZones.dbf
 *
 * The .dbf comes from ClimateZoneDataFiles.zip (basc.pnnl.gov, "Guide to
 * Determining Climate Zone by County — Data Files"), downloaded and unzipped
 * by hand; it is 5 MB of padded fields and is not committed. The CSV is.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';

import { countyRows, readDbf, renderCsv } from './lib.ts';

const path = process.argv[2];
if (!path) throw new Error('Usage: npm run climate-zones:extract -- path/to/ClimateZones.dbf');
const root = resolve(import.meta.dirname, '../..');
const { rows, dropped, noMoisture, stateFromFips, corrected } = countyRows(readDbf(new Uint8Array(readFileSync(path))));
writeFileSync(resolve(root, 'data/climate-zones/counties.csv'), renderCsv(rows));
console.log(`Wrote data/climate-zones/counties.csv — ${rows.length} counties.`);
console.log(`Dropped, no 2021 zone in the source: ${dropped.length} (${dropped.slice(0, 3).join('; ')}…)`);
console.log(`Zone given without a moisture letter below zone 7 (kept, letter left blank): ${noMoisture.join('; ') || 'none'}`);
console.log(`State taken from the FIPS prefix (blank in the source): ${stateFromFips.join('; ') || 'none'}`);
console.log(`Owner's corrections applied: ${corrected.join('; ') || 'none'}`);
