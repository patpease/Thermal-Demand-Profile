/**
 * Check this tool's annual and peak loads against PNNL's published DOE
 * commercial prototype results (ASHRAE 90.1-2019 prototypes, EnergyPlus).
 *
 *   npm run validate:pnnl            download (once), run, write the report
 *   npm run validate:pnnl -- --fresh re-download the inputs
 *
 * A back-end check only: not part of the app, the Worker or `npm test`.
 * PNNL's packages and the TMY3 weather are cached in data/validation/cache/
 * (gitignored); the report goes to docs/validation/pnnl.md and the numbers to
 * docs/validation/pnnl.json. The pure half — reading the published files,
 * building the tool's input, converting, the report — is pnnl-lib.ts, tested
 * by tests/validate-pnnl.test.ts. Nothing here tunes the model.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { parseEpw } from '@peasestudio/weather';

import { metrics } from '../../src/engine/metrics.ts';
import { designDays } from '../../src/engine/rts/designDays.ts';
import { run } from '../../src/engine/run.ts';
import { typeDefaults } from '../../src/model/defaults.ts';
import type { BuildingInput } from '../../src/model/types.ts';
import { caseResult, CITIES, packageUrl, PROTOTYPES, publishedFacts, reportMarkdown, SOURCES, toolCase, toolResult } from './pnnl-lib.ts';
import type { CaseResult, City, Prototype } from './pnnl-lib.ts';
import { readZipEntry } from './zip.ts';

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, '../..');
const cache = resolve(root, 'data/validation/cache');
const outDir = resolve(root, 'docs/validation');
const fresh = process.argv.includes('--fresh');

async function cached(name: string, url: string): Promise<Uint8Array> {
  const file = resolve(cache, name);
  if (!fresh && existsSync(file)) return new Uint8Array(readFileSync(file));
  const response = await fetch(url, { headers: { 'User-Agent': 'thermal-demand-profile-studio validation (github.com/patpease)' } });
  if (!response.ok) throw new Error(`${response.status} for ${url}`);
  const bytes = new Uint8Array(await response.arrayBuffer());
  writeFileSync(file, bytes);
  console.log(`fetched ${name} (${Math.round(bytes.length / 1024)} KB)`);
  return bytes;
}

mkdirSync(cache, { recursive: true });
mkdirSync(outDir, { recursive: true });

const text = (bytes: Uint8Array) => new TextDecoder('latin1').decode(bytes);
const weatherZip = await cached('ASHRAE901_epw.zip', SOURCES.weather.url);
const cities = Object.keys(CITIES) as City[];
const weather = new Map(
  cities.map((city) => {
    const file = parseEpw(text(readZipEntry(weatherZip, (n) => n.endsWith(CITIES[city]))), { source: 'upload' });
    if (!file.year) throw new Error(`${city}: ${file.problems.join('; ')}`);
    return [city, file] as const;
  }),
);

function tool(input: BuildingInput, city: City, zone: CaseResult['zone']) {
  const epw = weather.get(city)!;
  const profile = run(input, epw.year!);
  const design = designDays(input, epw.year!, { epw: epw.designConditions });
  const m = metrics(profile, design, input.mix, input.geometry.gfa, zone);
  const worst = design.cooling?.worst;
  return toolResult(
    m,
    input.geometry.gfa,
    profile.coolingSensible,
    {
      heating: `${design.conditions.heating.dryBulb} °C, ${design.conditions.heating.basis}`,
      cooling: worst ? `month ${worst.month}, ${worst.condition.maxDryBulb} °C (${worst.condition.basis}; τ ${worst.condition.tauBasis})` : 'not computed',
    },
    [...profile.warnings, ...profile.surfaces.warnings],
  );
}

const cases: CaseResult[] = [];
for (const prototype of Object.keys(PROTOTYPES) as Prototype[]) {
  const zip = await cached(`ASHRAE901_${prototype}_STD2019.zip`, packageUrl(prototype));
  for (const city of cities) {
    const stem = `ASHRAE901_${prototype}_STD2019_${city}`;
    const facts = publishedFacts(prototype, city, text(readZipEntry(zip, (n) => n === `${stem}.table.htm`)), text(readZipEntry(zip, (n) => n === `${stem}.idf`)));
    const defaults = typeDefaults(PROTOTYPES[prototype].tool, facts.zone).params;
    const published = toolCase(facts, defaults, 'published');
    const own = toolCase(facts, defaults, 'tool');
    const c = caseResult(facts, published.conversions, { published: tool(published.input, city, facts.zone), defaults: tool(own.input, city, facts.zone) }, weather.get(city)!.year!);
    cases.push(c);
    const pct = (t: number, p: number) => `${Math.round((t / p - 1) * 100)}%`;
    console.log(
      `${PROTOTYPES[prototype].label}, ${city} (${facts.zone}): heating ${c.tool.published.annual.heating.toFixed(1)} vs ${c.pnnl.delivered.heating.toFixed(1)} (${pct(c.tool.published.annual.heating, c.pnnl.delivered.heating)}), ` +
        `cooling ${c.tool.published.annual.cooling.toFixed(1)} vs ${c.pnnl.delivered.cooling.toFixed(1)} (${pct(c.tool.published.annual.cooling, c.pnnl.delivered.cooling)}), ` +
        `DHW ${c.tool.published.annual.dhw.toFixed(1)} vs ${c.pnnl.delivered.dhw.toFixed(1)} kWh/m²·yr`,
    );
  }
}

const date = new Date().toISOString().slice(0, 10);
writeFileSync(resolve(outDir, 'pnnl.md'), reportMarkdown({ date, cases, weatherFiles: CITIES }));
writeFileSync(
  resolve(outDir, 'pnnl.json'),
  `${JSON.stringify(
    {
      generated: date,
      source: `${SOURCES.page.title} (${SOURCES.page.url})`,
      units: 'annual kWh/m2/yr; peaks W/m2; facts in SI as published (m2, W/m2K, W/m2, m3, J, GJ)',
      cases: cases.map(({ facts, ...rest }) => ({ ...rest, facts })),
    },
    null,
    1,
  )}\n`,
);
console.log('report: docs/validation/pnnl.md');
