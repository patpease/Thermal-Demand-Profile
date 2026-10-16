/**
 * A US site's climate zone by its county: the 2021 IECC county designations
 * (those of ANSI/ASHRAE Standard 169-2013), as PNNL-33270 publishes them
 * (generated/countyZones.ts). This is the zone the tool uses when it knows
 * the county; degree days (climateZone.ts) only stand in when it does not.
 */
import type { ClimateZone } from './zones.ts';
import { normaliseZone } from './zones.ts';

/**
 * Lower case, "County"/"Parish"/"Borough" and the like taken off,
 * punctuation folded — so a geocoder's "Suffolk County" meets PNNL's
 * "Suffolk", "City of Richmond" meets "Richmond", and "Saint Louis" meets
 * "St. Louis". The importer builds its
 * keys with this same function.
 */
export function countyKey(name: string): string {
  return name
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/\b(county|parish|borough|city and borough|census area|municipality|municipio)\b/g, ' ')
    .replace(/^city of\b/, ' ')
    .replace(/\bsaint\b/g, 'st')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

export interface CountyZone {
  /** As published: "5A", or "7"; "4" where the source gives no letter. */
  readonly published: string;
  /** The zone the stock knows (zone 0 folds into 1, as zones.ts does). */
  readonly zone: ClimateZone | null;
  readonly county: string;
  readonly state: string;
  /** False where the source gives a zone below 7 without its moisture letter. */
  readonly moistureKnown: boolean;
}

export const COUNTY_SOURCE =
  '2021 IECC county climate zone (ANSI/ASHRAE Standard 169-2013), from PNNL-33270, Guide to Determining Climate Zone by County: Building America and IECC 2021 Updates (PNNL, 2022)';

export function lookupCounty(table: Readonly<Record<string, string>>, state: string, county: string): CountyZone | null {
  const row = table[state];
  if (!row || !county) return null;
  const key = countyKey(county);
  const hit = row.split('|').find((e) => e.slice(0, e.indexOf('=')) === key);
  if (!hit) return null;
  const published = hit.slice(hit.indexOf('=') + 1);
  const n = Number.parseInt(published, 10);
  const moistureKnown = n >= 7 || /[ABC]$/.test(published);
  return { published, zone: moistureKnown ? normaliseZone(n === 0 ? `1${published.slice(1)}` : published) : null, county, state, moistureKnown };
}
