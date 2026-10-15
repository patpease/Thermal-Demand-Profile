/**
 * Copy Thermal Network Studio's stock data into data/stock/, once per NLR
 * release. Run from this repo with the sibling checked out beside it:
 *
 *   node scripts/stock/vendor.ts ../thermal-network-studio
 *
 * Two files come across, unchanged in substance:
 *   - targets.json      ComStock 2025 R3 / ResStock 2025 R1 intensities by
 *                       type × zone × vintage (extracted there from ~3 GB)
 *   - calibration.json  the per-archetype × zone targets that tool fitted to,
 *                       including the DHW intensity this tool uses as its
 *                       default (owner, 15 October 2026) and which zones
 *                       borrowed a neighbour's numbers
 * plus SOURCE.md naming the sibling commit. `npm run import:stock` then
 * generates src/model/generated/stock.ts from these alone.
 */
import { execFileSync } from 'node:child_process';
import { copyFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';

const sibling = resolve(process.argv[2] ?? '../thermal-network-studio');
const out = resolve(import.meta.dirname, '../../data/stock');

const mod = (await import(resolve(sibling, 'src/loads/generated/calibration.ts'))) as {
  CALIBRATION: Record<string, Record<string, unknown>>;
  DHW_EFFICIENCY: Record<string, number>;
};
writeFileSync(
  resolve(out, 'calibration.json'),
  `${JSON.stringify({ generatedBy: 'thermal-network-studio scripts/calibrate/fit.ts, vendored by scripts/stock/vendor.ts', dhwEfficiency: mod.DHW_EFFICIENCY, calibration: mod.CALIBRATION })}\n`,
);
copyFileSync(resolve(sibling, 'data/calibration/targets.json'), resolve(out, 'targets.json'));

const commit = execFileSync('git', ['-C', sibling, 'rev-parse', '--short', 'HEAD'], { encoding: 'utf8' }).trim();
writeFileSync(
  resolve(out, 'SOURCE.md'),
  `# Stock data

Vendored from thermal-network-studio at commit \`${commit}\` by
\`scripts/stock/vendor.ts\`. Do not edit; re-vendor for a new NLR release.

- \`targets.json\` — that repo's \`data/calibration/targets.json\`, unchanged.
- \`calibration.json\` — its generated \`CALIBRATION\` table and
  \`DHW_EFFICIENCY\`, as JSON.

Data includes information from the ComStock™ and ResStock™ datasets developed
by the National Laboratory of the Rockies (NLR) with funding from the U.S.
Department of Energy (DOE). CC BY 4.0.
`,
);
console.log(`Vendored stock data from thermal-network-studio ${commit}.`);
