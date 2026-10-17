/**
 * A parsed batch → one CSV per run (phase 08b, PLAN §8).
 *
 * Weather is fetched ONCE per distinct site and source, through the same
 * relay paths and the same client code the browser uses (climate/client.ts),
 * so a run here and the same building on the page read the same year. The
 * zone comes the page's way too: the county's published zone for a US site
 * found by name, the weather's degree days otherwise, unless the run names
 * one. A run that cannot be resolved is reported with what it lacks, in the
 * API's own field names; the rest still run.
 *
 * `execute` is the one step that costs CPU — the 8760, the design days, the
 * CSV. The Worker hands each run to its own invocation through a service
 * binding (PLAN §8); tests and local runs call it in-process.
 */
import type { EpwFile, GeocodeMatch, WeatherYear } from '@peasestudio/weather';

import { fetchTypicalYear, fetchYear } from '../climate/client.ts';
import type { GetJson } from '../climate/client.ts';
import { PATHS } from '../climate/relay.ts';
import type { GeocodePayload } from '../climate/relay.ts';
import { compute } from '../engine/compute.ts';
import { profileCsv } from '../engine/csv.ts';
import { degreeDays, thermalZone, zoneOf } from '../model/climateZone.ts';
import { lookupCounty } from '../model/countyZone.ts';
import { resolveProject, shortSite } from '../model/project.ts';
import type { Project } from '../model/project.ts';
import type { BuildingInput } from '../model/types.ts';
import { withUnit } from '../model/units.ts';
import type { UnitSystem } from '../model/units.ts';
import type { ClimateZone } from '../model/zones.ts';
import { ENVELOPE_FIELDS, GEOMETRY_FIELDS } from './fields.ts';
import type { ParsedRequest, ParsedRun, RunError, WeatherSpec } from './request.ts';

/** What one run's CPU-bound step needs; JSON-safe, so it can cross a service binding. */
export interface Job {
  readonly id: string;
  readonly input: BuildingInput;
  readonly weather: WeatherYear;
  readonly zone: ClimateZone | null;
  readonly epwDesign: EpwFile['designConditions'];
  readonly units: UnitSystem;
  readonly components: boolean;
  readonly site: string | null;
}

export interface RunSummary {
  readonly id: string;
  readonly site: string | null;
  /** What the geocoder matched, when the run named its site; null for coordinates. */
  readonly matched: string | null;
  readonly alternatives: number;
  readonly latitude: number;
  readonly longitude: number;
  readonly zone: ClimateZone;
  readonly zoneBasis: string;
  readonly weather: string;
  /** Printed in the run's units. */
  readonly designHeating: string;
  readonly designCooling: string;
  readonly coincidentHeating: string;
  readonly coincidentCooling: string;
  readonly annualHeating: string;
  readonly annualCooling: string;
  readonly dhwPeak: string;
  readonly simultaneousHours: number;
}

export interface Executed {
  readonly csv: string;
  readonly figures: Omit<RunSummary, 'id' | 'site' | 'matched' | 'alternatives' | 'latitude' | 'longitude' | 'zone' | 'zoneBasis' | 'weather'>;
}

/** The CPU-bound step, in this invocation. */
export function execute(job: Job): Executed {
  const r = compute({ input: job.input, weather: job.weather, zone: job.zone, ddy: null, epw: job.epwDesign });
  const csv = profileCsv(job.input, job.weather, r.profile, r.design, r.metrics, { units: job.units, components: job.components, ...(job.site ? { site: job.site } : {}) });
  const m = r.metrics;
  const u = job.units;
  return {
    csv,
    figures: {
      designHeating: withUnit('load', m.heating.peak, u),
      designCooling: r.design.cooling ? withUnit('coolingLoad', m.cooling.peak, u) : 'awaiting ASHRAE Ch. 18 RTF tables',
      coincidentHeating: withUnit('load', m.heating.coincident.value, u),
      coincidentCooling: withUnit('coolingLoad', m.cooling.coincident.value, u),
      annualHeating: withUnit('energy', m.heating.annual, u),
      annualCooling: withUnit('energy', m.cooling.annual, u),
      dhwPeak: withUnit('load', m.dhw.peak.value, u),
      simultaneousHours: m.simultaneous.hours,
    },
  };
}

export interface RunDeps {
  /** The relay, as the browser reaches it: /api/geocode and /api/weather. */
  readonly getJson: GetJson;
  /** The county table, loaded when a US site is found by name. */
  readonly countyZones: () => Promise<Readonly<Record<string, string>>>;
  /** An EPW attached to the request (multipart), read in memory. */
  readonly epw?: EpwFile | null;
  readonly execute?: (job: Job) => Promise<Executed>;
  readonly components?: boolean;
  readonly today?: Date;
}

export interface BatchResult {
  readonly runs: readonly (RunSummary & { readonly csv: string })[];
  readonly errors: readonly RunError[];
}

/** API names for the page's field keys, for "missing: …". */
const API_NAME: Record<string, string> = {
  zone: 'climate_zone',
  ...Object.fromEntries(Object.entries(GEOMETRY_FIELDS).map(([k, f]) => [`geometry.${k}`, f.name])),
  ...Object.fromEntries(Object.entries(ENVELOPE_FIELDS).map(([k, f]) => [`envelope.${k}`, `envelope.${f.name}`])),
};

export function missingMessage(blocking: readonly string[]): string {
  // The form factor waits only on the square plan's inputs when they are what is missing.
  const squarePlanWaits = blocking.includes('geometry.storeys') || blocking.includes('geometry.floorToFloor') || blocking.includes('geometry.gfa');
  const keys = squarePlanWaits ? blocking.filter((k) => k !== 'geometry.formFactor') : blocking;
  return `Missing: ${keys.map((k) => API_NAME[k] ?? k).join(', ')}. The tool has no published default for these; give them in the run.`;
}

const weatherKey = (spec: WeatherSpec, lat: number, lon: number) => `${spec.kind}|${spec.kind === 'year' ? spec.year : ''}|${lat.toFixed(2)}|${lon.toFixed(2)}`;

export async function runBatch(req: ParsedRequest, deps: RunDeps): Promise<BatchResult> {
  const errors: RunError[] = [...req.errors];
  const geocodes = new Map<string, Promise<readonly GeocodeMatch[]>>();
  const years = new Map<string, Promise<WeatherYear>>();
  const run = deps.execute ?? (async (job: Job) => execute(job));

  const geocode = (name: string) => {
    if (!geocodes.has(name)) geocodes.set(name, deps.getJson(`${PATHS.geocode}?q=${encodeURIComponent(name)}`).then((b) => (b as GeocodePayload).matches));
    return geocodes.get(name)!;
  };
  const weatherFor = (spec: WeatherSpec, lat: number, lon: number): Promise<WeatherYear> => {
    if (spec.kind === 'epw') {
      const year = deps.epw?.year;
      return year ? Promise.resolve(year) : Promise.reject(new Error('weather is an EPW, but no file named "epw" is attached, or it holds no usable year.'));
    }
    const key = weatherKey(spec, lat, lon);
    if (!years.has(key)) {
      years.set(key, spec.kind === 'year' ? fetchYear(deps.getJson, lat, lon, spec.year) : fetchTypicalYear(deps.getJson, lat, lon, deps.today).then((t) => t.year));
    }
    return years.get(key)!;
  };

  const one = async (r: ParsedRun): Promise<(RunSummary & { csv: string }) | null> => {
    try {
      // Where: coordinates as given, else the geocoder's first match — reported, never silent.
      let lat = r.site.latitude;
      let lon = r.site.longitude;
      let matched: GeocodeMatch | null = null;
      let alternatives = 0;
      if (r.site.name && (lat === null || r.project.zone === null)) {
        const matches = await geocode(r.site.name);
        if (matches.length === 0 && lat === null) throw new Error(`No place called "${r.site.name}". Give lat and lon instead.`);
        matched = matches[0] ?? null;
        alternatives = Math.max(0, matches.length - 1);
        if (lat === null && matched) ((lat = matched.latitude), (lon = matched.longitude));
      }
      const epwSite = r.weather.kind === 'epw' ? deps.epw?.year?.site : undefined;
      if (lat === null || lon === null) {
        if (!epwSite) throw new Error('A run needs a site or lat and lon.');
        ((lat = epwSite.latitude), (lon = epwSite.longitude));
      }
      const weather = await weatherFor(r.weather, lat, lon);

      // The zone, the page's way.
      let project: Project = r.project;
      let basis = 'given';
      if (project.zone === null) {
        const county = matched && matched.countryCode === 'US' && matched.admin2 ? lookupCounty(await deps.countyZones(), matched.admin1, matched.admin2) : null;
        if (county?.zone) {
          project = { ...project, zone: county.zone, zoneBasis: 'county', zoneCounty: `${county.county}, ${county.state}` };
          basis = `county: ${county.county}, ${county.state} (PNNL-33270, 2021 IECC)`;
        } else {
          const n = county ? Number.parseInt(county.published, 10) : thermalZone(degreeDays(weather.dryBulbC));
          project = { ...project, zone: zoneOf(n, 'A'), zoneBasis: 'derived' };
          basis = county ? `county ${county.county}, ${county.state}: zone ${n}, moisture A assumed` : 'derived from the weather’s degree days; moisture A assumed';
        }
      }
      const resolved = resolveProject(project);
      if (resolved.mixProblem) throw new Error('mix must add to 100% with each type once.');
      if (!resolved.input) throw new Error(missingMessage(resolved.blocking));

      const siteName = r.site.name ? shortSite(matched?.label ?? r.site.name) : epwSite ? shortSite(epwSite.label) : null;
      const out = await run({
        id: r.id,
        input: resolved.input,
        weather,
        zone: project.zone,
        epwDesign: r.weather.kind === 'epw' ? (deps.epw?.designConditions ?? null) : null,
        units: req.units,
        components: deps.components ?? false,
        site: siteName,
      });
      return {
        id: r.id,
        site: r.site.name,
        matched: matched?.label ?? null,
        alternatives,
        latitude: lat,
        longitude: lon,
        zone: project.zone!,
        zoneBasis: basis,
        weather: weather.label,
        ...out.figures,
        csv: out.csv,
      };
    } catch (e) {
      errors.push({ id: r.id, message: e instanceof Error ? e.message : String(e) });
      return null;
    }
  };

  const done = await Promise.all(req.runs.map(one));
  return { runs: done.filter((x): x is RunSummary & { csv: string } => x !== null), errors };
}
