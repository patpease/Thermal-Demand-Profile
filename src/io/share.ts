/**
 * The share link (PLAN D8: inputs only). The whole state goes in the URL
 * fragment — there is no store — as compact JSON in base64url (Heat Balance
 * Studio's rule: a naive JSON.stringify runs past 2,000 characters, which
 * some mail clients wrap and some chat apps truncate).
 *
 * A link from a future VERSION is refused rather than half-read: a plausible
 * building that is not the one that was sent is worse than an honest
 * failure. Anything malformed returns null and the caller ignores it.
 *
 * A dropped weather file cannot travel (nothing uploaded, nothing kept): the
 * link carries its name, and the opener is asked for the file.
 */
import { BUILDING_TYPES } from '../model/buildingTypes.ts';
import { ROOF_ASSEMBLIES, WALL_ASSEMBLIES } from '../model/constructions.ts';
import { HEAT_RECOVERY, LEAKAGE_GRADES } from '../model/defaults.ts';
import { EXAMPLE_KEYS, MAX_TYPES } from '../model/project.ts';
import type { MixEntry, OverrideKey, Place, Project, TypeOverrides, WeatherMode } from '../model/project.ts';
import type { BuildingTypeId, MassClass, SurfaceColour } from '../model/types.ts';
import { ZONES } from '../model/zones.ts';
import type { ClimateZone } from '../model/zones.ts';
import type { UnitSystem } from '../model/units.ts';

export const SHARE_VERSION = 1;
export const SHARE_PARAM = 's';

export interface SharedState {
  readonly project: Project;
  readonly place: Place | null;
  readonly weather: { readonly mode: WeatherMode; readonly year: number | null; readonly file: string | null };
  readonly units: UnitSystem;
}

const OVERRIDES: readonly OverrideKey[] = ['areaPerPerson', 'sensiblePerPerson', 'latentPerPerson', 'lighting', 'equipment', 'dhwKWhPerM2', 'heatOccupied', 'coolOccupied', 'heatSetback', 'coolSetback', 'supplyAir'];
const BASIS = { county: 'c', derived: 'd', chosen: 'u', example: 'e' } as const;
const MODES = { current: 'c', actual: 'a', file: 'f', sample: 's' } as const;
const KINDS = { geocoded: 'g', coordinates: 'c', file: 'f', sample: 's' } as const;
const MASSES: readonly MassClass[] = ['very-light', 'light', 'medium', 'heavy', 'very-heavy'];

/**
 * Seven significant figures: far finer than any input, and short. Seven, not
 * six (R7): a round IP number stored in SI needs them — 250,000 ft² is
 * 23,225.76 m². Links written with six still open.
 */
const n7 = (v: number | null) => (v === null ? null : Number(v.toPrecision(7)));
/** Coordinates to 1e-5° (~1 m). */
const deg = (v: number) => Math.round(v * 1e5) / 1e5;
const invert = <T extends string>(m: Record<T, string>) => Object.fromEntries(Object.entries(m).map(([k, v]) => [v, k])) as Record<string, T>;

function toBase64Url(text: string): string {
  const bytes = new TextEncoder().encode(text);
  let bin = '';
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function fromBase64Url(s: string): string | null {
  if (!/^[A-Za-z0-9_-]*$/.test(s)) return null;
  try {
    const bin = atob(s.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (s.length % 4)) % 4));
    return new TextDecoder('utf-8', { fatal: true }).decode(Uint8Array.from(bin, (c) => c.charCodeAt(0)));
  } catch {
    return null;
  }
}

export function encodeShare(s: SharedState): string {
  const p = s.project;
  const exampleMask = EXAMPLE_KEYS.reduce((m, k, i) => (p.example.includes(k) ? m | (1 << i) : m), 0);
  const body = {
    v: SHARE_VERSION,
    u: s.units,
    z: p.zone,
    zb: p.zoneBasis ? BASIS[p.zoneBasis] : null,
    zc: p.zoneCounty,
    m: p.mix.map((m) => {
      const o = OVERRIDES.filter((k) => m.overrides[k] !== undefined).map((k) => [OVERRIDES.indexOf(k), n7(m.overrides[k]!)]);
      return o.length ? [m.id, n7(m.pct), o] : [m.id, n7(m.pct)];
    }),
    g: [p.geometry.gfa, p.geometry.storeys, p.geometry.floorToFloor, p.geometry.wwr, p.geometry.formFactor].map(n7),
    e: [p.envelope.uWall, p.envelope.uWindow, p.envelope.uRoof, p.envelope.uGround, p.envelope.shgc, p.envelope.slabEdgeF].map(n7),
    c: [p.envelope.wallColour, p.envelope.roofColour, p.envelope.wallConstruction, p.envelope.roofConstruction],
    a: [p.airtightness, p.heatRecovery, MASSES.indexOf(p.mass), n7(p.dhwSupplyC)],
    x: exampleMask,
    pl: s.place ? [s.place.label, deg(s.place.latitude), deg(s.place.longitude), KINDS[s.place.kind], s.place.county?.state ?? null, s.place.county?.name ?? null] : null,
    w: [MODES[s.weather.mode], s.weather.year, s.weather.file],
  };
  return toBase64Url(JSON.stringify(body));
}

// ------------------------------------------------------------------ decode

const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const numOrNull = (v: unknown): number | null | undefined => (v === null ? null : isNum(v) ? v : undefined);
const str = (v: unknown, max = 200): string | null | undefined => (v === null ? null : typeof v === 'string' && v.length <= max ? v : undefined);
const one = <T extends string>(v: unknown, options: readonly T[]): T | undefined => (options as readonly unknown[]).includes(v) ? (v as T) : undefined;

class Bad extends Error {}
const need = <T>(v: T | undefined): T => {
  if (v === undefined) throw new Bad();
  return v;
};

export function decodeShare(encoded: string): SharedState | null {
  const text = fromBase64Url(encoded);
  if (text === null) return null;
  let raw: Record<string, unknown>;
  try {
    raw = JSON.parse(text) as Record<string, unknown>;
  } catch {
    return null;
  }
  if (!raw || typeof raw !== 'object' || raw['v'] !== SHARE_VERSION) return null;
  try {
    const ids = BUILDING_TYPES.map((t) => t.id);
    const mixRaw = need(Array.isArray(raw['m']) ? (raw['m'] as unknown[]) : undefined);
    if (mixRaw.length < 1 || mixRaw.length > MAX_TYPES) throw new Bad();
    const mix: MixEntry[] = mixRaw.map((m) => {
      if (!Array.isArray(m)) throw new Bad();
      const id = need(one<BuildingTypeId>(m[0], ids));
      const pct = need(isNum(m[1]) && m[1] >= 0 && m[1] <= 100 ? m[1] : undefined);
      const overrides: { -readonly [K in OverrideKey]?: number } = {};
      if (m[2] !== undefined) {
        if (!Array.isArray(m[2])) throw new Bad();
        for (const o of m[2] as unknown[]) {
          if (!Array.isArray(o) || !isNum(o[0]) || !isNum(o[1])) throw new Bad();
          overrides[need(OVERRIDES[o[0]])] = o[1];
        }
      }
      return { id, pct, overrides: overrides as TypeOverrides };
    });
    const g = need(Array.isArray(raw['g']) && raw['g'].length === 5 ? (raw['g'] as unknown[]) : undefined).map((v) => need(numOrNull(v)));
    const e = need(Array.isArray(raw['e']) && raw['e'].length === 6 ? (raw['e'] as unknown[]) : undefined).map((v) => need(numOrNull(v)));
    const c = need(Array.isArray(raw['c']) && raw['c'].length === 4 ? (raw['c'] as unknown[]) : undefined);
    const a = need(Array.isArray(raw['a']) && raw['a'].length === 4 ? (raw['a'] as unknown[]) : undefined);
    const colours: readonly SurfaceColour[] = ['light', 'dark'];
    const zone = raw['z'] === null ? null : need(one<ClimateZone>(raw['z'], ZONES));
    const basis = raw['zb'] === null ? null : need(invert(BASIS)[raw['zb'] as string]);
    const mask = need(isNum(raw['x']) ? raw['x'] : undefined);
    const project: Project = {
      example: EXAMPLE_KEYS.filter((_, i) => mask & (1 << i)),
      zone,
      zoneBasis: zone === null ? null : basis,
      zoneCounty: need(str(raw['zc'])),
      mix,
      geometry: { gfa: g[0]!, storeys: g[1]!, floorToFloor: g[2]!, wwr: g[3]!, formFactor: g[4]! },
      envelope: {
        uWall: e[0]!,
        uWindow: e[1]!,
        uRoof: e[2]!,
        uGround: e[3]!,
        shgc: e[4]!,
        slabEdgeF: e[5]!,
        wallColour: need(one(c[0], colours)),
        roofColour: need(one(c[1], colours)),
        wallConstruction: c[2] === null ? null : need(one(c[2], Object.keys(WALL_ASSEMBLIES) as (keyof typeof WALL_ASSEMBLIES)[])),
        roofConstruction: c[3] === null ? null : need(one(c[3], Object.keys(ROOF_ASSEMBLIES) as (keyof typeof ROOF_ASSEMBLIES)[])),
      },
      airtightness: need(one(a[0], Object.keys(LEAKAGE_GRADES) as (keyof typeof LEAKAGE_GRADES)[])),
      heatRecovery: need(one(a[1], Object.keys(HEAT_RECOVERY) as (keyof typeof HEAT_RECOVERY)[])),
      mass: need(isNum(a[2]) ? MASSES[a[2]] : undefined),
      dhwSupplyC: need(numOrNull(a[3])),
    };
    let place: Place | null = null;
    if (raw['pl'] !== null) {
      const pl = need(Array.isArray(raw['pl']) && raw['pl'].length === 6 ? (raw['pl'] as unknown[]) : undefined);
      const lat = need(isNum(pl[1]) && Math.abs(pl[1]) <= 90 ? pl[1] : undefined);
      const lon = need(isNum(pl[2]) && Math.abs(pl[2]) <= 180 ? pl[2] : undefined);
      const state = need(str(pl[4]));
      const county = need(str(pl[5]));
      place = {
        label: need(str(pl[0])) ?? '',
        latitude: lat,
        longitude: lon,
        kind: need(invert(KINDS)[pl[3] as string]),
        county: state && county ? { state, name: county } : null,
      };
    }
    const w = need(Array.isArray(raw['w']) && raw['w'].length === 3 ? (raw['w'] as unknown[]) : undefined);
    const mode = need(invert(MODES)[w[0] as string]);
    const year = need(numOrNull(w[1]));
    return { project, place, weather: { mode, year, file: need(str(w[2])) }, units: need(one<UnitSystem>(raw['u'], ['IP', 'SI'])) };
  } catch (err) {
    if (err instanceof Bad) return null;
    throw err;
  }
}

/** The link for this page: same origin and path, state in the fragment. */
export function shareUrl(base: string, s: SharedState): string {
  const url = new URL(base);
  url.hash = `${SHARE_PARAM}=${encodeShare(s)}`;
  return url.toString();
}

/** The state in a location's fragment, or null. */
export function readShare(hash: string): SharedState | null {
  const m = new RegExp(`^#?${SHARE_PARAM}=([A-Za-z0-9_-]+)$`).exec(hash);
  return m ? decodeShare(m[1]!) : null;
}
