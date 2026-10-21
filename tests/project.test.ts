import { describe, expect, it } from 'vitest';

import { squarePlanFormFactor } from '../src/engine/geometry.ts';
import { degreeDays, thermalZone, zoneOf } from '../src/model/climateZone.ts';
import { edited, emptyProject, EXAMPLE_PROJECT, resolveProject } from '../src/model/project.ts';
import { boston2024, bostonOffice } from './helpers/fixtures.ts';

describe('resolveProject', () => {
  it('turns the example into exactly the Boston office fixture', () => {
    const r = resolveProject(EXAMPLE_PROJECT);
    expect(r.blocking).toEqual([]);
    expect(r.input).toEqual(bostonOffice());
  });

  it('labels every value the example set as the example, and nothing as a default it is not', () => {
    const r = resolveProject(EXAMPLE_PROJECT);
    expect(r.sources['geometry.gfa']?.kind).toBe('example');
    expect(r.sources['mix.0.latentPerPerson']?.kind).toBe('example');
    expect(r.sources['mix.0.lighting']?.kind).toBe('cited');
    expect(r.sources['mix.0.heatOccupied']?.kind).toBe('tool'); // the owner's setpoint (R9), chipped "default"
    expect(resolveProject({ ...EXAMPLE_PROJECT, mix: [{ id: 'single-family', pct: 100, overrides: {} }], example: [] }).sources['mix.0.heatOccupied']?.kind).toBe('archetype');
  });

  it('drops the example chip from a field once it is edited', () => {
    const p = { ...EXAMPLE_PROJECT, geometry: { ...EXAMPLE_PROJECT.geometry, gfa: 10_000 }, example: edited(EXAMPLE_PROJECT, 'geometry.gfa') };
    const r = resolveProject(p);
    expect(r.sources['geometry.gfa']?.kind).toBe('user');
    expect(r.sources['geometry.storeys']?.kind).toBe('example');
  });

  it('holds the run for every required value and invents none', () => {
    const r = resolveProject({ ...emptyProject(), zone: '5A', zoneBasis: 'chosen' });
    expect(r.input).toBeNull();
    expect(r.blocking).toEqual(
      expect.arrayContaining(['geometry.gfa', 'geometry.storeys', 'geometry.floorToFloor', 'geometry.wwr', 'envelope.uWall', 'envelope.uWindow', 'envelope.uRoof', 'envelope.uGround', 'envelope.shgc']),
    );
    // Latent per person comes from Ch. 18 Table 1 now: neither missing nor blocking.
    expect(r.missing).not.toContain('mix.0.latentPerPerson');
    expect(r.blocking).not.toContain('mix.0.latentPerPerson');
  });

  it('defaults the form factor to the square plan, as the engine computes it', () => {
    const p = { ...EXAMPLE_PROJECT, geometry: { ...EXAMPLE_PROJECT.geometry, formFactor: null } };
    const r = resolveProject(p);
    expect(r.sources['geometry.formFactor']?.kind).toBe('derived');
    expect(r.input?.geometry.formFactor).toBeCloseTo(squarePlanFormFactor(23_225.76, 12, 3.96), 12);
  });

  it('refuses a mix that does not add to 100% or repeats a type', () => {
    const sum = resolveProject({ ...EXAMPLE_PROJECT, mix: [{ id: 'office-large', pct: 80, overrides: {} }] });
    expect(sum.mixProblem).toBe('sum');
    expect(sum.input).toBeNull();
    const dup = resolveProject({
      ...EXAMPLE_PROJECT,
      mix: [
        { id: 'hotel', pct: 50, overrides: {} },
        { id: 'hotel', pct: 50, overrides: {} },
      ],
    });
    expect(dup.mixProblem).toBe('duplicate');
  });

  it('blends a mixed use by the shares given', () => {
    const r = resolveProject({
      ...EXAMPLE_PROJECT,
      mix: [
        { id: 'office-large', pct: 80, overrides: {} },
        { id: 'retail-standalone', pct: 15, overrides: {} },
        { id: 'restaurant', pct: 5, overrides: {} },
      ],
    });
    expect(r.input?.mix.map((t) => t.share)).toEqual([0.8, 0.15, 0.05]);
  });
});

describe('climate zone from degree days', () => {
  // Boston is 5A by county (ASHRAE 169), but 2024 was warm: 2,930 °C·day
  // puts the single year in zone 4. Why a derived zone is a suggestion to
  // check, never silently trusted (BACKLOG).
  it('puts warm Boston 2024 in zone 4, short of its published 5A', () => {
    const dd = degreeDays(boston2024().dryBulbC);
    expect(dd.hdd18).toBeGreaterThan(2900);
    expect(dd.hdd18).toBeLessThan(3000);
    expect(thermalZone(dd)).toBe(4);
  });

  it('reads the thresholds at their edges', () => {
    expect(thermalZone({ hdd18: 0, cdd10: 5001 })).toBe(1);
    expect(thermalZone({ hdd18: 0, cdd10: 3501 })).toBe(2);
    expect(thermalZone({ hdd18: 2000, cdd10: 3500 })).toBe(3);
    expect(thermalZone({ hdd18: 2001, cdd10: 1000 })).toBe(4);
    expect(thermalZone({ hdd18: 7001, cdd10: 0 })).toBe(8);
  });

  it('keeps only letters the stock knows', () => {
    expect(zoneOf(5, 'C')).toBe('5A');
    expect(zoneOf(3, 'C')).toBe('3C');
    expect(zoneOf(7, 'A')).toBe('7');
    expect(zoneOf(1, 'B')).toBe('1A');
  });
});

describe('climate zone by county (PNNL-33270, 2021 IECC / ASHRAE 169-2013)', () => {
  it('finds Boston’s county as the geocoder names it', async () => {
    const { COUNTY_ZONES } = await import('../src/model/generated/countyZones.ts');
    const { lookupCounty } = await import('../src/model/countyZone.ts');
    expect(lookupCounty(COUNTY_ZONES, 'Massachusetts', 'Suffolk County')?.zone).toBe('5A');
    expect(lookupCounty(COUNTY_ZONES, 'Massachusetts', 'Suffolk')?.zone).toBe('5A'); // Open-Meteo's admin2
    expect(lookupCounty(COUNTY_ZONES, 'Virginia', 'City of Richmond')?.zone).toBe('4A');
    expect(lookupCounty(COUNTY_ZONES, 'Nevada', 'Carson City')?.zone).toBe('4B');
    expect(lookupCounty(COUNTY_ZONES, 'New York', 'Suffolk County')?.zone).toBe('4A');
    expect(lookupCounty(COUNTY_ZONES, 'Missouri', 'Saint Louis County')?.zone).toBe('4A');
    expect(lookupCounty(COUNTY_ZONES, 'Louisiana', 'Orleans Parish')?.zone).toBe('2A');
    expect(lookupCounty(COUNTY_ZONES, 'Alaska', 'North Slope Borough')?.zone).toBe('8');
    expect(lookupCounty(COUNTY_ZONES, 'Massachusetts', 'Nowhere County')).toBeNull();
  });

  it('carries the owner’s correction for Bristol city, Virginia: 4A', async () => {
    const { COUNTY_ZONES } = await import('../src/model/generated/countyZones.ts');
    const { lookupCounty } = await import('../src/model/countyZone.ts');
    expect(lookupCounty(COUNTY_ZONES, 'Virginia', 'Bristol')?.zone).toBe('4A');
  });

  it('does not invent a letter the source leaves out', async () => {
    const { lookupCounty } = await import('../src/model/countyZone.ts');
    const z = lookupCounty({ Virginia: 'bristol=4' }, 'Virginia', 'Bristol');
    expect(z?.moistureKnown).toBe(false);
    expect(z?.zone).toBeNull();
  });

  it('cites the county for the example', () => {
    expect(resolveProject(EXAMPLE_PROJECT).sources['zone']?.kind).toBe('cited');
  });

  it('is generated from the committed CSV, unchanged', async () => {
    const { readFileSync } = await import('node:fs');
    const { resolve } = await import('node:path');
    const { parseCsv, renderTable } = await import('../scripts/climate-zones/lib.ts');
    const rows = parseCsv(readFileSync(resolve(import.meta.dirname, '../data/climate-zones/counties.csv'), 'utf8'));
    expect(rows.length).toBe(3141);
    const committed = readFileSync(resolve(import.meta.dirname, '../src/model/generated/countyZones.ts'), 'utf8');
    const body = renderTable(rows, '').source;
    expect(committed.endsWith(body.slice(body.indexOf('/** State')))).toBe(true);
  });
});
