/**
 * The API's CPU budget (PLAN §8): one run plus its CSV, timed in Node on the
 * same modules the Worker bundles. The plan's free-plan target is 8 ms.
 *
 * Owner, 16 October 2026: leave the engine as it is for the proof of concept
 * and move to Workers Paid after the first community feedback. So this
 * REPORTS against 8 ms and fails only past `--fail-above` (CI: a regression
 * guard, not the target).   npm run budget [-- --fail-above 1500]
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { gunzipSync } from 'node:zlib';

import { execute } from '../src/api/runner.ts';
import { resolveProject, EXAMPLE_PROJECT } from '../src/model/project.ts';

const TARGET_MS = 8;
const failAbove = Number(process.argv[process.argv.indexOf('--fail-above') + 1]) || Infinity;
const root = resolve(import.meta.dirname, '..');
const weather = JSON.parse(gunzipSync(readFileSync(resolve(root, 'tests/fixtures/boston-2024.json.gz'))).toString()).year;
const input = resolveProject(EXAMPLE_PROJECT).input!;
const job = { id: 'budget', input, weather, zone: '5A' as const, epwDesign: null, units: 'IP' as const, components: false, site: 'Boston, Massachusetts' };

for (let k = 0; k < 3; k++) execute(job);
const times: number[] = [];
for (let k = 0; k < 10; k++) {
  const t0 = performance.now();
  execute(job);
  times.push(performance.now() - t0);
}
times.sort((a, b) => a - b);
const median = times[5]!;
console.log(`One run + CSV: median ${median.toFixed(1)} ms (min ${times[0]!.toFixed(1)}, max ${times[9]!.toFixed(1)}) against the free plan's ${TARGET_MS} ms.`);
console.log(median <= TARGET_MS ? 'Within the free-plan budget.' : 'Over the free-plan budget: the deployed API needs Workers Paid (owner, 16 Oct 2026: the plan after first feedback).');
if (median > failAbove) {
  console.error(`Regression: over the ${failAbove} ms guard.`);
  process.exit(1);
}
