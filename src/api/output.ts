/**
 * The batch as one long CSV with `run_id` (the default), or as a ZIP of one
 * CSV per run plus summary.csv and errors.csv (`?format=zip`), PLAN §8.
 * A per-run CSV in the ZIP is byte-for-byte the page's own export of the
 * same building (rule 13, tests/golden-api.test.ts).
 */
import type { RunError } from './request.ts';
import type { BatchResult, RunSummary } from './runner.ts';
import { zip } from './zip.ts';

const cell = (s: string | number | null) => {
  const v = s === null ? '' : String(s);
  return /[",\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v;
};

export const fileName = (id: string) => `${id.replace(/[^A-Za-z0-9._-]+/g, '-') || 'run'}.csv`;

const matchLine = (r: RunSummary) =>
  r.matched
    ? `site "${r.site}" matched ${r.matched} (${r.latitude.toFixed(2)}, ${r.longitude.toFixed(2)})${r.alternatives ? `; ${r.alternatives} other match${r.alternatives === 1 ? '' : 'es'}, give lat and lon to choose` : ''}`
    : `site ${r.site ? `"${r.site}" at ` : ''}${r.latitude.toFixed(2)}, ${r.longitude.toFixed(2)}`;

export function longTable(batch: BatchResult): string {
  const out: string[] = [];
  for (const e of batch.errors) out.push(`# error [${e.id}]: ${e.message}`);
  let header: string | null = null;
  const body: string[] = [];
  for (const r of batch.runs) {
    out.push(`# [${r.id}] ${matchLine(r)}; zone ${r.zone} (${r.zoneBasis})`);
    for (const line of r.csv.split('\n')) {
      if (!line) continue;
      if (line.startsWith('#')) out.push(`# [${r.id}] ${line.slice(2)}`);
      else if (/^hour,/.test(line)) header ??= `run_id,${line}`;
      else body.push(`${cell(r.id)},${line}`);
    }
  }
  if (header) out.push(header);
  return `${[...out, ...body].join('\n')}\n`;
}

export function summaryCsv(runs: readonly RunSummary[]): string {
  const cols = ['run_id', 'site', 'matched', 'latitude', 'longitude', 'zone', 'zone_basis', 'weather', 'design_heating', 'design_cooling', 'coincident_heating', 'coincident_cooling', 'annual_heating', 'annual_cooling', 'dhw_peak', 'simultaneous_hours'];
  const rows = runs.map((r) =>
    [r.id, r.site, r.matched, r.latitude.toFixed(5), r.longitude.toFixed(5), r.zone, r.zoneBasis, r.weather, r.designHeating, r.designCooling, r.coincidentHeating, r.coincidentCooling, r.annualHeating, r.annualCooling, r.dhwPeak, r.simultaneousHours]
      .map(cell)
      .join(','),
  );
  return `${[cols.join(','), ...rows].join('\n')}\n`;
}

export const errorsCsv = (errors: readonly RunError[]) => `${['run_id,error', ...errors.map((e) => `${cell(e.id)},${cell(e.message)}`)].join('\n')}\n`;

export function zipBatch(batch: BatchResult): Uint8Array<ArrayBuffer> {
  return zip([
    ...batch.runs.map((r) => ({ name: fileName(r.id), text: r.csv })),
    { name: 'summary.csv', text: summaryCsv(batch.runs) },
    { name: 'errors.csv', text: errorsCsv(batch.errors) },
  ]);
}
