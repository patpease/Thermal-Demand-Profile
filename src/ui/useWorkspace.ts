/**
 * The workspace: the project, where it is, which weather it runs on, and the
 * latest run. One hook so the rail and the results read the same state.
 *
 * Weather is fetched only when a location and a source are chosen; nothing
 * calls the network on load. The example runs on the bundled sample, so the
 * tool works with the relay down.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import { describeChoices, parseDdy, parseEpw } from '@peasestudio/weather';
import type { DdyFile, EpwFile, GeocodeMatch, WeatherYear } from '@peasestudio/weather';

import { fetchTypicalYear, fetchYear } from '../climate/client';
import { PATHS } from '../climate/relay';
import type { GeocodePayload } from '../climate/relay';
import type { ComputeResult } from '../engine/compute';
import type { SharedState } from '../io/share';
import { degreeDays, thermalZone, zoneOf, zoneNumber } from '../model/climateZone';
import type { Moisture } from '../model/climateZone';
import { lookupCounty } from '../model/countyZone';
import type { CountyZone } from '../model/countyZone';
import { emptyProject, EXAMPLE_PROJECT, resolveProject } from '../model/project';
import type { Place, Project, WeatherMode } from '../model/project';
import type { BuildingInput } from '../model/types';
import type { Engine, Services } from './services';

export type { Place, WeatherMode } from '../model/project';

export interface WeatherState {
  readonly status: 'idle' | 'loading' | 'ready' | 'error';
  readonly year: WeatherYear | null;
  /** "Jan 2019, Feb 2023, …" for a typical year. */
  readonly months: string | null;
  readonly message: string | null;
}

export interface RunState {
  readonly status: 'idle' | 'running' | 'done' | 'error';
  readonly result: ComputeResult | null;
  /** The input the result was computed from (the rail may have moved on since). */
  readonly input: BuildingInput | null;
  /** The weather year it ran on. */
  readonly weather: WeatherYear | null;
  readonly ms: number | null;
  readonly message: string | null;
}

/** "42.36, -71.06" → coordinates; anything else is a place name. */
export function parseCoordinates(q: string): { latitude: number; longitude: number } | null {
  const m = /^\s*(-?\d{1,2}(?:\.\d+)?)\s*[, ]\s*(-?\d{1,3}(?:\.\d+)?)\s*$/.exec(q);
  if (!m) return null;
  const latitude = Number(m[1]);
  const longitude = Number(m[2]);
  return Math.abs(latitude) <= 90 && Math.abs(longitude) <= 180 ? { latitude, longitude } : null;
}

const placeOf = (m: GeocodeMatch): Place => ({
  label: m.label,
  latitude: m.latitude,
  longitude: m.longitude,
  kind: 'geocoded',
  county: m.countryCode === 'US' && m.admin1 && m.admin2 ? { state: m.admin1, name: m.admin2 } : null,
});

export const RUN_DEBOUNCE_MS = 250;

export function useWorkspace(services: Services) {
  const [project, setProject] = useState<Project>(() => emptyProject());
  const [place, setPlace] = useState<Place | null>(null);
  /** Every match of the last search; the place is one of them. */
  const [matches, setMatches] = useState<readonly GeocodeMatch[]>([]);
  const [chosen, setChosen] = useState<GeocodeMatch | null>(null);
  const alternatives = place?.kind === 'geocoded' ? matches.filter((m) => m !== chosen) : [];
  const [search, setSearch] = useState<{
    status: 'idle' | 'searching' | 'none' | 'error';
    message: string | null;
  }>({ status: 'idle', message: null });
  const [mode, setMode] = useState<WeatherMode>('current');
  const [actualYear, setActualYear] = useState<number>(() => new Date().getFullYear() - 1);
  const [epw, setEpw] = useState<{ name: string; file: EpwFile } | null>(null);
  const [ddy, setDdy] = useState<{ name: string; file: DdyFile } | null>(null);
  const [moisture, setMoisture] = useState<Moisture>('A');
  const [weather, setWeather] = useState<WeatherState>({
    status: 'idle',
    year: null,
    months: null,
    message: null,
  });
  const [runState, setRun] = useState<RunState>({
    status: 'idle',
    result: null,
    input: null,
    weather: null,
    ms: null,
    message: null,
  });

  const resolution = useMemo(() => resolveProject(project), [project]);

  // ------------------------------------------------------------ location

  const find = useCallback(
    async (q: string) => {
      const coords = parseCoordinates(q);
      if (coords) {
        setPlace({ label: q.trim(), ...coords, kind: 'coordinates', county: null });
        setMatches([]);
        setSearch({ status: 'idle', message: null });
        if (mode === 'sample' || mode === 'file') setMode('current');
        return;
      }
      setSearch({ status: 'searching', message: null });
      try {
        const body = (await services.getJson(`${PATHS.geocode}?q=${encodeURIComponent(q)}`)) as GeocodePayload;
        const first = body.matches[0];
        if (!first) return setSearch({ status: 'none', message: null });
        // Shown with its alternatives, never taken silently (CLAUDE.md).
        setPlace(placeOf(first));
        setMatches(body.matches);
        setChosen(first);
        setSearch({ status: 'idle', message: null });
        if (mode === 'sample' || mode === 'file') setMode('current');
      } catch (err) {
        setSearch({
          status: 'error',
          message: err instanceof Error ? err.message : String(err),
        });
      }
    },
    [services, mode],
  );

  const pick = useCallback((m: GeocodeMatch) => {
    setChosen(m);
    setPlace(placeOf(m));
  }, []);

  // ------------------------------------------------------------- weather

  const dropFile = useCallback(async (file: File) => {
    const text = await file.text();
    if (/\.ddy$/i.test(file.name) || /SizingPeriod:DesignDay/i.test(text.slice(0, 20000))) {
      setDdy({ name: file.name, file: parseDdy(text) });
      return;
    }
    const parsed = parseEpw(text, { source: 'historic' });
    setEpw({ name: file.name, file: parsed });
    setMode('file');
    if (parsed.year)
      setPlace({
        label: parsed.year.site.label,
        latitude: parsed.year.site.latitude,
        longitude: parsed.year.site.longitude,
        kind: 'file',
        county: null,
      });
  }, []);

  const weatherKey =
    mode === 'sample'
      ? 'sample'
      : mode === 'file'
        ? `file|${epw?.name ?? ''}`
        : place
          ? `${mode}|${place.latitude.toFixed(2)}|${place.longitude.toFixed(2)}|${mode === 'actual' ? actualYear : ''}`
          : 'none';

  useEffect(() => {
    let live = true;
    const done = (s: WeatherState) => live && setWeather(s);
    if (weatherKey === 'none') {
      done({ status: 'idle', year: null, months: null, message: null });
      return;
    }
    if (mode === 'file') {
      if (!epw) done({ status: 'idle', year: null, months: null, message: null });
      else if (!epw.file.year)
        done({
          status: 'error',
          year: null,
          months: null,
          message: epw.file.problems.join(' ') || 'The file holds no usable year.',
        });
      else
        done({
          status: 'ready',
          year: epw.file.year,
          months: null,
          message: null,
        });
      return;
    }
    setWeather((w) => ({ ...w, status: 'loading', message: null }));
    const load: Promise<{ year: WeatherYear; months: string | null }> =
      mode === 'sample'
        ? services.loadSample().then((year) => ({ year, months: null }))
        : mode === 'actual'
          ? fetchYear(services.getJson, place!.latitude, place!.longitude, actualYear).then((year) => ({ year, months: null }))
          : fetchTypicalYear(services.getJson, place!.latitude, place!.longitude).then((t) => ({ year: t.year, months: describeChoices(t) }));
    load.then(
      ({ year, months }) => done({ status: 'ready', year, months, message: null }),
      (err: unknown) =>
        done({
          status: 'error',
          year: null,
          months: null,
          message: err instanceof Error ? err.message : String(err),
        }),
    );
    return () => {
      live = false;
    };
    // weatherKey carries place, mode, year and file.
  }, [weatherKey, services]);

  // The zone: the county's published zone where the county is known, else
  // the weather's degree days — unless the user chose one.
  const [countyZone, setCountyZone] = useState<CountyZone | null>(null);
  const countyKey = place?.county ? `${place.county.state}|${place.county.name}` : '';
  useEffect(() => {
    let live = true;
    if (!countyKey) {
      setCountyZone(null);
      return;
    }
    const [state, name] = countyKey.split('|') as [string, string];
    // The table is ~36 kB: loaded once, when a US place is first found.
    void import('../model/generated/countyZones').then(({ COUNTY_ZONES }) => live && setCountyZone(lookupCounty(COUNTY_ZONES, state, name)));
    return () => {
      live = false;
    };
  }, [countyKey]);

  const degree = useMemo(() => (weather.year ? degreeDays(weather.year.dryBulbC) : null), [weather.year]);
  const derivedNumber = degree ? thermalZone(degree) : null;
  useEffect(() => {
    setProject((p) => {
      if (p.zoneBasis === 'chosen' || p.zoneBasis === 'example') return p;
      if (countyZone) {
        const zone = countyZone.zone ?? zoneOf(Number.parseInt(countyZone.published, 10), moisture);
        const label = `${countyZone.county}, ${countyZone.state}`;
        return p.zone === zone && p.zoneBasis === 'county' && p.zoneCounty === label ? p : { ...p, zone, zoneBasis: 'county', zoneCounty: label };
      }
      // The example's county stays until a place without one replaces it.
      if (p.zoneBasis === 'county' && countyKey) return p;
      if (derivedNumber === null) return p.zoneBasis === 'county' ? { ...p, zone: null, zoneBasis: null, zoneCounty: null } : p;
      return { ...p, zone: zoneOf(derivedNumber, moisture), zoneBasis: 'derived', zoneCounty: null };
    });
  }, [countyZone, countyKey, derivedNumber, moisture]);

  const chooseZone = useCallback((zone: Project['zone']) => {
    setProject((p) => ({
      ...p,
      zone,
      zoneBasis: 'chosen',
      zoneCounty: null,
      example: p.example.filter((k) => k !== 'zone'),
    }));
    if (zone) setMoisture((/[ABC]$/.exec(zone)?.[0] as Moisture | undefined) ?? 'A');
  }, []);

  // ----------------------------------------------------------------- run

  const engine = useRef<Engine | null>(null);
  useEffect(() => {
    engine.current = services.createEngine();
    return () => engine.current?.dispose();
  }, [services]);

  const latest = useRef(0);
  useEffect(() => {
    const input = resolution.input;
    const year = weather.status === 'ready' ? weather.year : null;
    if (!input || !year) {
      setRun({
        status: 'idle',
        result: null,
        input: null,
        weather: null,
        ms: null,
        message: null,
      });
      return;
    }
    const id = ++latest.current;
    setRun((r) => ({ ...r, status: 'running' }));
    const timer = setTimeout(() => {
      engine.current
        ?.run({
          input,
          weather: year,
          zone: project.zone,
          ddy: ddy?.file ?? null,
          epw: mode === 'file' ? (epw?.file.designConditions ?? null) : null,
        })
        .then(
          ({ result, ms }) => id === latest.current && setRun({ status: 'done', result, input, weather: year, ms, message: null }),
          (err: unknown) =>
            id === latest.current &&
            setRun({
              status: 'error',
              result: null,
              input: null,
              weather: null,
              ms: null,
              message: err instanceof Error ? err.message : String(err),
            }),
        );
    }, RUN_DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [resolution.input, weather, ddy, epw, mode, project.zone]);

  // ------------------------------------------------------------- example

  const loadExample = useCallback(() => {
    setProject(EXAMPLE_PROJECT);
    setPlace({
      label: 'Boston, Massachusetts, United States',
      latitude: 42.36,
      longitude: -71.06,
      kind: 'sample',
      county: { state: 'Massachusetts', name: 'Suffolk County' },
    });
    setMatches([]);
    setMoisture('A');
    setMode('sample');
  }, []);

  /** A share link's state, in place of whatever was here. */
  const applyShared = useCallback((s: SharedState) => {
    setProject(s.project);
    setPlace(s.place);
    setMatches([]);
    setEpw(null);
    setDdy(null);
    if (s.weather.year !== null) setActualYear(s.weather.year);
    setMode(s.weather.mode);
  }, []);

  const clear = useCallback(() => {
    setProject(emptyProject());
    setPlace(null);
    setMatches([]);
    setEpw(null);
    setDdy(null);
    setMode('current');
  }, []);

  const shared = (units: SharedState['units']): SharedState => ({
    project,
    place,
    weather: { mode, year: mode === 'actual' ? actualYear : null, file: mode === 'file' ? (epw?.name ?? null) : null },
    units,
  });

  return {
    applyShared,
    shared,
    project,
    setProject,
    resolution,
    place,
    alternatives,
    search,
    find,
    pick,
    mode,
    setMode,
    actualYear,
    setActualYear,
    epw,
    ddy,
    dropFile,
    removeDdy: () => setDdy(null),
    weather,
    degree,
    derivedNumber,
    countyZone,
    moisture,
    setMoisture,
    chooseZone,
    run: runState,
    loadExample,
    clear,
    zoneNumber,
  };
}

export type Workspace = ReturnType<typeof useWorkspace>;
