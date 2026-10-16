/**
 * PNNL's county climate zones → the table this tool looks a site up in.
 *
 * Source: PNNL-33270, Guide to Determining Climate Zone by County: Building
 * America and IECC 2021 Updates (Antonopoulos, Gilbride, Margiotta,
 * Kaltreider, PNNL, September 2022, doi:10.2172/1893981), and its data file
 * ClimateZoneDataFiles.zip (basc.pnnl.gov). The 2021 IECC county
 * designations are those of ANSI/ASHRAE Standard 169-2013.
 *
 * Pure: parsing and rendering only, so tests reach it without files.
 */
import { countyKey } from '../../src/model/countyZone.ts';

export interface CountyRow {
  /** 5-digit county FIPS. */
  readonly fips: string;
  readonly state: string;
  readonly county: string;
  /** 2021 IECC thermal zone, 1–8. */
  readonly zone: number;
  /** A, B, C, or '' where the source gives none (zones 7 and 8). */
  readonly moisture: string;
}

/**
 * Corrections the owner has made to the published file, by county FIPS. Each
 * is applied by the extractor, printed on every run and recorded in
 * data/climate-zones/SOURCE.md — the CSV is never edited by hand.
 */
export const OWNER_CORRECTIONS: Readonly<Record<string, { readonly moisture: string; readonly note: string }>> = {
  // PNNL's file gives Bristol city zone 4 with no moisture letter.
  '51520': { moisture: 'A', note: 'Bristol city, Virginia: moisture A (owner, 16 October 2026)' },
};

/** dBASE III: a 32-byte header, 32-byte field descriptors, fixed-width records. */
export function readDbf(bytes: Uint8Array): Record<string, string>[] {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const count = view.getUint32(4, true);
  const headerLength = view.getUint16(8, true);
  const recordLength = view.getUint16(10, true);
  const decoder = new TextDecoder('utf-8');
  const fields: { name: string; length: number }[] = [];
  for (let i = 32; bytes[i] !== 0x0d; i += 32) {
    const raw = bytes.subarray(i, i + 11);
    const end = raw.indexOf(0);
    fields.push({ name: decoder.decode(raw.subarray(0, end < 0 ? 11 : end)), length: bytes[i + 16]! });
  }
  const rows: Record<string, string>[] = [];
  for (let r = 0; r < count; r++) {
    let at = headerLength + r * recordLength;
    if (bytes[at] === 0x2a) continue; // deleted
    at += 1;
    const row: Record<string, string> = {};
    for (const f of fields) {
      row[f.name] = decoder.decode(bytes.subarray(at, at + f.length)).trim();
      at += f.length;
    }
    rows.push(row);
  }
  return rows;
}

/**
 * Keep the 2021 columns. Rows with no zone (Puerto Rico's municipios, as
 * published) are dropped and counted; a missing moisture letter below zone 7
 * is kept as '' and reported, never filled.
 */
export function countyRows(dbf: readonly Record<string, string>[]): { rows: CountyRow[]; dropped: string[]; noMoisture: string[]; stateFromFips: string[]; corrected: string[] } {
  const rows: CountyRow[] = [];
  const dropped: string[] = [];
  const noMoisture: string[] = [];
  const stateFromFips: string[] = [];
  const corrected: string[] = [];
  // A row with no state name takes it from its FIPS state prefix, as every
  // other row with that prefix names it: a fact of the code, not a guess.
  const stateOf = new Map<string, string>();
  for (const r of dbf) if (r['State']) stateOf.set((r['GEOID'] ?? '').replace(/^G/, '').slice(0, 2), r['State']);
  for (const r of dbf) {
    const fips = (r['GEOID'] ?? '').replace(/^G/, '');
    const zone = Number(r['IECC21']);
    let state = r['State'] ?? '';
    if (!state && stateOf.has(fips.slice(0, 2))) {
      state = stateOf.get(fips.slice(0, 2))!;
      stateFromFips.push(`${r['Country']} (${fips}) → ${state}`);
    }
    const name = `${r['Country']}, ${state}`;
    if (!/^\d{5}$/.test(fips) || !Number.isInteger(zone) || zone < 0 || zone > 8) {
      dropped.push(name);
      continue;
    }
    let moisture = /^[ABC]$/.test(r['Moisture21'] ?? '') ? r['Moisture21']! : '';
    const fix = OWNER_CORRECTIONS[fips];
    if (fix) {
      corrected.push(`${fix.note} (published: ${moisture || 'no letter'})`);
      moisture = fix.moisture;
    }
    if (!moisture && zone < 7) noMoisture.push(name);
    // The DBF names the county column "Country".
    rows.push({ fips, state, county: r['Country']!, zone, moisture });
  }
  rows.sort((a, b) => a.fips.localeCompare(b.fips));
  return { rows, dropped, noMoisture, stateFromFips, corrected };
}

const csvCell = (s: string) => (/[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s);

export function renderCsv(rows: readonly CountyRow[]): string {
  return ['fips,state,county,zone,moisture', ...rows.map((r) => [r.fips, r.state, r.county, String(r.zone), r.moisture].map(csvCell).join(','))].join('\n') + '\n';
}

export function parseCsv(text: string): CountyRow[] {
  const lines = text.trim().split('\n').slice(1);
  return lines.map((line) => {
    const cells: string[] = [];
    let cur = '';
    let quoted = false;
    for (let i = 0; i < line.length; i++) {
      const c = line[i]!;
      if (quoted) {
        if (c === '"' && line[i + 1] === '"') (cur += '"'), i++;
        else if (c === '"') quoted = false;
        else cur += c;
      } else if (c === '"') quoted = true;
      else if (c === ',') cells.push(cur), (cur = '');
      else cur += c;
    }
    cells.push(cur);
    const [fips, state, county, zone, moisture] = cells;
    return { fips: fips!, state: state!, county: county!, zone: Number(zone), moisture: moisture ?? '' };
  });
}

/**
 * Generated module: per state, county key → "5A" (the zone as published,
 * letter and all). Where two entries share a key (Virginia's independent
 * cities beside counties of the same name), they agree on the zone in this
 * edition; a disagreement is refused.
 */
export function renderTable(rows: readonly CountyRow[], banner: string): { source: string; collisions: string[] } {
  const states = new Map<string, Map<string, string>>();
  const collisions: string[] = [];
  for (const r of rows) {
    const s = states.get(r.state) ?? new Map<string, string>();
    states.set(r.state, s);
    const key = countyKey(r.county);
    const value = `${r.zone}${r.moisture}`;
    const had = s.get(key);
    if (had && had !== value) throw new Error(`${r.county}, ${r.state}: two entries, ${had} and ${value}`);
    if (had) collisions.push(`${r.county}, ${r.state}`);
    s.set(key, value);
  }
  const body = [...states.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([state, m]) => `  ${JSON.stringify(state)}: ${JSON.stringify([...m.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([k, v]) => `${k}=${v}`).join('|'))},`)
    .join('\n');
  return {
    source: `${banner}\n/** State → "county key=zone|…" (keys from countyKey). */\nexport const COUNTY_ZONES: Readonly<Record<string, string>> = {\n${body}\n};\n`,
    collisions,
  };
}
