/**
 * The input rail (phase 06, PLAN §4): six numbered groups, every value with
 * its source chip, every number in the unit system on screen.
 *
 * The rail edits a `Project` (canonical SI) through the workspace and never
 * computes a default itself: what a field shows is what `resolveProject`
 * and `resolveType` say, so the chip and the number cannot disagree.
 */
import { createContext, Fragment, useContext, useId, useState } from 'react';
import type { ReactNode } from 'react';

import { lastCompleteYear, FIRST_ARCHIVE_YEAR } from '@peasestudio/weather';

import { RAIL, SOURCE_CHIPS } from '../config/copy';
import { surfaces } from '../engine/geometry';
import { moistureOptions } from '../model/climateZone';
import type { Moisture } from '../model/climateZone';
import { ROOF_ASSEMBLIES, WALL_ASSEMBLIES } from '../model/constructions';
import type { RoofConstructionId, WallConstructionId } from '../model/constructions';
import { BUILDING_TYPES, buildingType } from '../model/buildingTypes';
import { CONSTRUCTION_BY_MASS, HEAT_RECOVERY, LEAKAGE_GRADES } from '../model/defaults';
import { groupKeys, MAX_TYPES, resolveType } from '../model/project';
import type { FieldSource, HeatRecoveryKind, LeakageGrade, MixEntry, OverrideKey, Project } from '../model/project';
import type { BuildingTypeId, MassClass, SurfaceColour } from '../model/types';
import { fromDisplay, LABELS, toDisplay, withUnit } from '../model/units';
import type { Quantity, UnitSystem } from '../model/units';
import { ZONES } from '../model/zones';
import type { ClimateZone } from '../model/zones';
import { NumberField, PERCENT } from './NumberField';
import type { Display } from './NumberField';
import { SourceChip } from './SourceChip';
import type { Workspace } from './useWorkspace';

const PLAIN_PERCENT: Display = { to: (v) => v, from: (v) => v, unit: '%' };
const UNITLESS: Display = { to: (v) => v, from: (v) => v, unit: '' };

/** A rail label for a field key, for the "still needed" line. */
export function fieldLabel(key: string, project: Project): string {
  const m = /^mix\.(\d+)\.(\w+)$/.exec(key);
  if (m) {
    const entry = project.mix[Number(m[1])];
    const what = LABEL_OF[m[2] as OverrideKey] ?? m[2];
    return entry && project.mix.length > 1 ? `${what} (${buildingType(entry.id).label})` : String(what);
  }
  const labels: Record<string, string> = {
    zone: RAIL.zone,
    'geometry.gfa': RAIL.gfa,
    'geometry.storeys': RAIL.storeys,
    'geometry.floorToFloor': RAIL.floorToFloor,
    'geometry.wwr': RAIL.wwr,
    'geometry.formFactor': RAIL.formFactor,
    'envelope.uWall': `${RAIL.uWall} U`,
    'envelope.uWindow': `${RAIL.uWindow} U`,
    'envelope.uRoof': `${RAIL.uRoof} U`,
    'envelope.uGround': `${RAIL.uGround} U`,
    'envelope.shgc': RAIL.shgc,
  };
  return labels[key] ?? key;
}

function GroupStatus({ keys, sources, required }: { keys: readonly string[]; sources: Readonly<Record<string, FieldSource>>; required?: boolean }) {
  const kinds = keys.map((k) => sources[k]?.kind);
  const missing = kinds.filter((k) => k === 'missing').length;
  const defaults = kinds.filter((k) => k === 'cited' || k === 'archetype' || k === 'derived' || k === 'tool').length;
  const text = missing > 0 ? RAIL.missing(missing) : required ? RAIL.required : defaults > 0 ? RAIL.defaults(defaults) : RAIL.ready;
  return <span className={missing > 0 ? 'group-status group-status-missing' : 'group-status'}>{text}</span>;
}

/** In the phone's stepped sheet a group is the whole screen: never collapsed. */
const Stepped = createContext(false);

function Group(props: { n: number; title: string; status: ReactNode; children: ReactNode; collapsible?: boolean; defaultOpen?: boolean }) {
  const id = useId();
  const stepped = useContext(Stepped);
  const [open, setOpen] = useState(props.defaultOpen ?? true);
  const collapsible = props.collapsible && !stepped;
  const heading = (
    <>
      <span className="group-title">
        {props.n} · {props.title}
      </span>
      {props.status}
    </>
  );
  return (
    <section className="rail-group" aria-labelledby={id}>
      {collapsible ? (
        <h2 className="group-head" id={id}>
          <button type="button" className="group-toggle" aria-expanded={open} onClick={() => setOpen((o) => !o)}>
            {heading}
          </button>
        </h2>
      ) : (
        <h2 className="group-head" id={id}>
          {heading}
        </h2>
      )}
      {(!collapsible || open) && <div className="group-body">{props.children}</div>}
    </section>
  );
}

function Select<T extends string>(props: {
  label: string;
  value: T;
  options: readonly { value: T; label: string }[];
  onChange: (v: T) => void;
  chip?: ReactNode;
}) {
  const id = useId();
  return (
    <div className="field">
      <label htmlFor={id} className="field-label">
        <span>{props.label}</span>
      </label>
      <div className="field-control">
        <select id={id} className="field-select" value={props.value} onChange={(e) => props.onChange(e.target.value as T)}>
          {props.options.map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </select>
      </div>
      {props.chip}
    </div>
  );
}

const coord = (v: number) => v.toFixed(2);

// ------------------------------------------------------------- location

function LocationGroup({ w }: { w: Workspace }) {
  const [q, setQ] = useState('');
  const [showAll, setShowAll] = useState(false);
  const { place, alternatives, search, resolution, project } = w;
  const n = project.zone ? Number.parseInt(project.zone, 10) : null;
  const letters = n !== null && n < 7 ? moistureOptions(n) : [];
  return (
    <Group n={1} title={RAIL.location} status={<GroupStatus keys={groupKeys('location', project)} sources={resolution.sources} required={!place} />}>
      <form
        className="search"
        onSubmit={(e) => {
          e.preventDefault();
          if (q.trim().length >= 2) void w.find(q);
        }}
      >
        <label className="field-label" htmlFor="place-search">
          {RAIL.search}
        </label>
        <div className="search-row">
          <input
            id="place-search"
            className="field-input search-input"
            value={q}
            placeholder={RAIL.searchPlaceholder}
            onChange={(e) => setQ(e.target.value)}
            autoComplete="off"
          />
          <button type="submit" className="btn" disabled={search.status === 'searching'}>
            {search.status === 'searching' ? RAIL.searching : RAIL.find}
          </button>
        </div>
      </form>
      {search.status === 'none' && <p className="note">{RAIL.noMatch}</p>}
      {search.status === 'error' && search.message && <p className="note">{search.message}</p>}
      {place && (
        <p className="match" role="status">
          {place.kind === 'coordinates'
            ? RAIL.coordinates(coord(place.latitude), coord(place.longitude))
            : RAIL.matched(place.label, coord(place.latitude), coord(place.longitude))}
        </p>
      )}
      {alternatives.length > 0 && (
        <div className="alternatives">
          <button type="button" className="link-button" aria-expanded={showAll} onClick={() => setShowAll((s) => !s)}>
            {showAll ? RAIL.hideMatches : RAIL.otherMatches(alternatives.length)}
          </button>
          {showAll && (
            <ul className="alt-list">
              {alternatives.map((m) => (
                <li key={`${m.latitude},${m.longitude},${m.label}`}>
                  <button
                    type="button"
                    className="link-button"
                    onClick={() => {
                      w.pick(m);
                      setShowAll(false);
                    }}
                  >
                    {m.label} · {coord(m.latitude)}, {coord(m.longitude)}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
      <div className="field-pair">
        <Select<ClimateZone | ''>
          label={RAIL.zone}
          value={project.zone ?? ''}
          options={[...(project.zone ? [] : [{ value: '' as const, label: '—' }]), ...ZONES.map((z) => ({ value: z, label: z }))]}
          onChange={(z) => w.chooseZone(z === '' ? null : z)}
          chip={<SourceChip source={resolution.sources['zone']} />}
        />
        {(project.zoneBasis === 'derived' || (project.zoneBasis === 'county' && w.countyZone?.moistureKnown === false)) && letters.length > 1 && (
          <div className="segmented segmented-small" role="group" aria-label={RAIL.zone}>
            {letters.map((l: Moisture) => (
              <button key={l} type="button" aria-pressed={w.moisture === l} onClick={() => w.setMoisture(l)}>
                {l}
              </button>
            ))}
          </div>
        )}
      </div>
      {project.zoneBasis === 'derived' && w.derivedNumber !== null && <p className="note">{RAIL.zoneDerived(w.derivedNumber)}</p>}
      {project.zoneBasis === 'county' && project.zoneCounty && (
        <p className="note">
          {w.countyZone?.moistureKnown === false
            ? RAIL.zoneCountyNoLetter(project.zoneCounty, w.countyZone.published)
            : RAIL.zoneCounty(project.zoneCounty, w.countyZone?.published ?? project.zone ?? '')}
        </p>
      )}
    </Group>
  );
}

// ------------------------------------------------------------- building

function BuildingGroup({ w, units }: { w: Workspace; units: UnitSystem }) {
  const { project, resolution } = w;
  const total = project.mix.reduce((a, m) => a + m.pct, 0);
  const setMix = (mix: MixEntry[], dropExample = true) =>
    w.setProject((p) => ({
      ...p,
      mix,
      example: dropExample ? p.example.filter((k) => !k.startsWith('mix.')) : p.example,
    }));
  const problem = resolution.mixProblem;
  return (
    <Group n={2} title={RAIL.building} status={<GroupStatus keys={[]} sources={resolution.sources} required />}>
      <p className="field-label">{RAIL.mixLabel}</p>
      <ul className="mix">
        {project.mix.map((m, i) => {
          const used = new Set(project.mix.filter((_, j) => j !== i).map((x) => x.id));
          return (
            <li key={i} className="mix-row">
              <select
                className="field-select"
                aria-label={RAIL.typeLabel(i)}
                value={m.id}
                onChange={(e) =>
                  setMix(
                    project.mix.map((x, j) =>
                      j === i
                        ? {
                            id: e.target.value as BuildingTypeId,
                            pct: x.pct,
                            overrides: {},
                          }
                        : x,
                    ),
                  )
                }
              >
                {BUILDING_TYPES.filter((t) => t.id === m.id || !used.has(t.id)).map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.label}
                  </option>
                ))}
              </select>
              <NumberField
                label={RAIL.pctLabel(i)}
                value={m.pct}
                units={units}
                display={PLAIN_PERCENT}
                min={0}
                max={100}
                onChange={(v) =>
                  setMix(
                    project.mix.map((x, j) => (j === i ? { ...x, pct: v ?? 0 } : x)),
                    false,
                  )
                }
              />
              <button
                type="button"
                className="btn btn-icon btn-quiet"
                aria-label={RAIL.remove(buildingType(m.id).label)}
                disabled={project.mix.length === 1}
                onClick={() => setMix(project.mix.filter((_, j) => j !== i))}
              >
                ×
              </button>
            </li>
          );
        })}
      </ul>
      <div className="mix-bar" aria-hidden="true">
        {project.mix.map((m, i) => (
          <span key={i} className={`mix-bar-part mix-bar-${i % 2}`} style={{ flexGrow: Math.max(0, m.pct) }} />
        ))}
        {total < 100 && <span className="mix-bar-part mix-bar-empty" style={{ flexGrow: 100 - total }} />}
      </div>
      <div className="mix-foot">
        <button
          type="button"
          className="btn btn-small"
          disabled={project.mix.length >= MAX_TYPES}
          onClick={() => {
            const free = BUILDING_TYPES.find((t) => !project.mix.some((m) => m.id === t.id));
            if (free) setMix([...project.mix, { id: free.id, pct: Math.max(0, 100 - total), overrides: {} }], false);
          }}
        >
          {RAIL.addType}
        </button>
        <span className={problem ? 'mix-total mix-total-bad' : 'mix-total'} role="status">
          {RAIL.total(String(Math.round(total * 10) / 10))}
          {problem ? '' : ' ✓'}
        </span>
      </div>
      {problem && <p className="note">{problem === 'sum' ? RAIL.mixSum : problem === 'duplicate' ? RAIL.mixDuplicate : RAIL.mixCount}</p>}
    </Group>
  );
}

// ------------------------------------------------------------- geometry

function GeometryGroup({ w, units }: { w: Workspace; units: UnitSystem }) {
  const { project, resolution } = w;
  const g = project.geometry;
  const set = (key: keyof Project['geometry'], v: number | null) =>
    w.setProject((p) => ({
      ...p,
      geometry: { ...p.geometry, [key]: v },
      example: p.example.filter((k) => k !== `geometry.${key}`),
    }));
  const chip = (key: string) => <SourceChip source={resolution.sources[key]} />;
  const ff = g.formFactor ?? resolution.squarePlan;
  let summary: string | null = null;
  let warning: string | null = null;
  if (g.gfa && g.storeys && g.floorToFloor && g.wwr !== null && ff) {
    try {
      const s = surfaces({
        gfa: g.gfa,
        storeys: g.storeys,
        floorToFloor: g.floorToFloor,
        wwr: g.wwr,
        formFactor: ff,
      });
      const wall = Object.values(s.wallGross).reduce((a, b) => a + b, 0);
      const windows = Object.values(s.window).reduce((a, b) => a + b, 0);
      summary = RAIL.envelopeSummary(
        withUnit('area', ff * g.gfa, units, 0),
        withUnit('area', wall, units, 0),
        withUnit('area', windows, units, 0),
        withUnit('area', s.roof, units, 0),
      );
      warning = s.warnings.join(' ') || null;
    } catch (err) {
      warning = err instanceof Error ? err.message : String(err);
    }
  }
  return (
    <Group n={3} title={RAIL.geometry} status={<GroupStatus keys={groupKeys('geometry', project)} sources={resolution.sources} />}>
      <NumberField label={RAIL.gfa} value={g.gfa} units={units} quantity="area" min={1} onChange={(v) => set('gfa', v)} chip={chip('geometry.gfa')} />
      <NumberField
        label={RAIL.storeys}
        value={g.storeys}
        units={units}
        integer
        min={1}
        max={200}
        display={UNITLESS}
        onChange={(v) => set('storeys', v)}
        chip={chip('geometry.storeys')}
      />
      <NumberField
        label={RAIL.floorToFloor}
        value={g.floorToFloor}
        units={units}
        quantity="length"
        min={2}
        max={20}
        onChange={(v) => set('floorToFloor', v)}
        chip={chip('geometry.floorToFloor')}
      />
      <NumberField
        label={RAIL.wwr}
        note={RAIL.wwrNote}
        value={g.wwr}
        units={units}
        display={PERCENT}
        min={0}
        max={0.95}
        onChange={(v) => set('wwr', v)}
        chip={chip('geometry.wwr')}
      />
      <NumberField
        label={RAIL.formFactor}
        note={RAIL.formFactorNote}
        value={ff}
        units={units}
        display={UNITLESS}
        min={0.05}
        max={20}
        onChange={(v) => set('formFactor', v)}
        chip={chip('geometry.formFactor')}
      />
      {g.formFactor !== null && resolution.squarePlan !== null && (
        <button type="button" className="link-button" onClick={() => set('formFactor', null)}>
          {RAIL.useSquarePlan(resolution.squarePlan.toFixed(2))}
        </button>
      )}
      {summary && <p className="note">{summary}</p>}
      {warning && <p className="note note-warn">{warning}</p>}
    </Group>
  );
}

// ------------------------------------------------------------- envelope

function EnvelopeGroup({ w, units }: { w: Workspace; units: UnitSystem }) {
  const { project, resolution } = w;
  const e = project.envelope;
  const [asR, setAsR] = useState(false);
  const setE = <K extends keyof Project['envelope']>(key: K, v: Project['envelope'][K]) =>
    w.setProject((p) => ({
      ...p,
      envelope: { ...p.envelope, [key]: v },
      example: p.example.filter((k) => k !== `envelope.${key}`),
    }));
  const setTop = <K extends 'airtightness' | 'heatRecovery' | 'mass'>(key: K, v: Project[K]) =>
    w.setProject((p) => ({
      ...p,
      [key]: v,
      example: p.example.filter((k) => k !== key),
    }));
  const chip = (key: string) => <SourceChip source={resolution.sources[key]} />;
  // R is a reciprocal (rule 1): shown as 1/U through its own quantity, typed back the same way.
  const rDisplay: Display = {
    to: (u) => toDisplay('rValue', 1 / u, units),
    from: (r) => 1 / fromDisplay('rValue', r, units),
    unit: LABELS[units].rValue,
  };
  const uField = (key: 'uWall' | 'uWindow' | 'uRoof' | 'uGround', label: string) => (
    <NumberField
      key={`${key}-${asR}`}
      label={`${label} ${asR ? RAIL.rLabel : RAIL.uLabel}`}
      value={e[key]}
      units={units}
      quantity={asR ? undefined : 'uValue'}
      display={asR ? rDisplay : undefined}
      min={0.01}
      max={10}
      onChange={(v) => setE(key, v)}
      chip={chip(`envelope.${key}`)}
    />
  );
  const byMass = CONSTRUCTION_BY_MASS[project.mass];
  const missing = groupKeys('envelope', project).some((k) => resolution.sources[k]?.kind === 'missing');
  return (
    <Group n={4} title={RAIL.envelope} collapsible defaultOpen status={<GroupStatus keys={groupKeys('envelope', project)} sources={resolution.sources} />}>
      {missing && <p className="note">{RAIL.envelopeNote}</p>}
      <div className="field">
        <span className="field-label">{RAIL.showAs}</span>
        <div className="segmented segmented-small" role="group" aria-label={RAIL.showAs}>
          <button type="button" aria-pressed={!asR} onClick={() => setAsR(false)}>
            {RAIL.uLabel}
          </button>
          <button type="button" aria-pressed={asR} onClick={() => setAsR(true)}>
            {RAIL.rLabel}
          </button>
        </div>
      </div>
      {uField('uWall', RAIL.uWall)}
      {uField('uWindow', RAIL.uWindow)}
      {uField('uRoof', RAIL.uRoof)}
      {uField('uGround', RAIL.uGround)}
      <NumberField
        label={RAIL.shgc}
        value={e.shgc}
        units={units}
        display={UNITLESS}
        min={0.05}
        max={0.9}
        onChange={(v) => setE('shgc', v)}
        chip={chip('envelope.shgc')}
      />
      <NumberField
        label={RAIL.slabEdgeF}
        note={RAIL.slabEdgeNote}
        value={e.slabEdgeF}
        units={units}
        quantity="linearConductance"
        min={0.01}
        max={5}
        onChange={(v) => setE('slabEdgeF', v)}
        chip={chip('envelope.slabEdgeF')}
      />
      <Select<SurfaceColour>
        label={RAIL.wallColour}
        value={e.wallColour}
        options={(['light', 'dark'] as const).map((c) => ({
          value: c,
          label: RAIL.colours[c],
        }))}
        onChange={(v) => setE('wallColour', v)}
        chip={chip('envelope.wallColour')}
      />
      <Select<SurfaceColour>
        label={RAIL.roofColour}
        value={e.roofColour}
        options={(['light', 'dark'] as const).map((c) => ({
          value: c,
          label: RAIL.colours[c],
        }))}
        onChange={(v) => setE('roofColour', v)}
        chip={chip('envelope.roofColour')}
      />
      <Select<MassClass>
        label={RAIL.mass}
        value={project.mass}
        options={(Object.keys(RAIL.masses) as MassClass[]).map((m) => ({
          value: m,
          label: RAIL.masses[m],
        }))}
        onChange={(v) => setTop('mass', v)}
        chip={chip('mass')}
      />
      <Select<WallConstructionId | ''>
        label={RAIL.wallConstruction}
        value={e.wallConstruction ?? ''}
        options={[
          { value: '', label: RAIL.byMass(WALL_ASSEMBLIES[byMass.wall].label) },
          ...Object.values(WALL_ASSEMBLIES).map((a) => ({
            value: a.id as WallConstructionId,
            label: a.label,
          })),
        ]}
        onChange={(v) => setE('wallConstruction', v === '' ? null : v)}
        chip={chip('envelope.wallConstruction')}
      />
      <Select<RoofConstructionId | ''>
        label={RAIL.roofConstruction}
        value={e.roofConstruction ?? ''}
        options={[
          { value: '', label: RAIL.byMass(ROOF_ASSEMBLIES[byMass.roof].label) },
          ...Object.values(ROOF_ASSEMBLIES).map((a) => ({
            value: a.id as RoofConstructionId,
            label: a.label,
          })),
        ]}
        onChange={(v) => setE('roofConstruction', v === '' ? null : v)}
        chip={chip('envelope.roofConstruction')}
      />
      <Select<LeakageGrade>
        label={RAIL.airtightness}
        value={project.airtightness}
        options={(Object.keys(LEAKAGE_GRADES) as LeakageGrade[]).map((g) => ({
          value: g,
          label: RAIL.grades[g],
        }))}
        onChange={(v) => setTop('airtightness', v)}
        chip={chip('airtightness')}
      />
      <Select<HeatRecoveryKind>
        label={RAIL.heatRecovery}
        value={project.heatRecovery}
        options={(Object.keys(HEAT_RECOVERY) as HeatRecoveryKind[]).map((h) => ({
          value: h,
          label: h === 'none' ? RAIL.recoveries[h] : `${RAIL.recoveries[h]} · ${Math.round(HEAT_RECOVERY[h] * 100)}%`,
        }))}
        onChange={(v) => setTop('heatRecovery', v)}
        chip={chip('heatRecovery')}
      />
    </Group>
  );
}

// ---------------------------------------------------------------- gains

const GAIN_FIELDS: readonly {
  key: OverrideKey;
  quantity: Quantity;
  min: number;
  max: number;
  note?: string;
}[] = [
  {
    key: 'areaPerPerson',
    quantity: 'area',
    min: 0.5,
    max: 10_000,
    note: RAIL.perPerson,
  },
  { key: 'sensiblePerPerson', quantity: 'power', min: 0, max: 500 },
  { key: 'latentPerPerson', quantity: 'power', min: 0, max: 500 },
  { key: 'lighting', quantity: 'powerDensity', min: 0, max: 100 },
  { key: 'equipment', quantity: 'powerDensity', min: 0, max: 500 },
  {
    key: 'dhwKWhPerM2',
    quantity: 'energyIntensity',
    min: 0,
    max: 2000,
    note: RAIL.annual,
  },
  { key: 'heatOccupied', quantity: 'temperature', min: 5, max: 30 },
  { key: 'coolOccupied', quantity: 'temperature', min: 15, max: 35 },
  { key: 'heatSetback', quantity: 'temperature', min: 0, max: 30 },
  { key: 'coolSetback', quantity: 'temperature', min: 15, max: 40 },
  { key: 'supplyAir', quantity: 'airflowIntensity', min: 0, max: 0.03, note: RAIL.supplyAirNote },
];

const LABEL_OF: Record<OverrideKey, string> = {
  areaPerPerson: RAIL.areaPerPerson,
  sensiblePerPerson: RAIL.sensiblePerPerson,
  latentPerPerson: RAIL.latentPerPerson,
  lighting: RAIL.lighting,
  equipment: RAIL.equipment,
  dhwKWhPerM2: RAIL.dhwIntensity,
  heatOccupied: RAIL.heatOccupied,
  coolOccupied: RAIL.coolOccupied,
  heatSetback: RAIL.heatSetback,
  coolSetback: RAIL.coolSetback,
  supplyAir: RAIL.supplyAir,
};

function valueOf(p: ReturnType<typeof resolveType>['params'], k: OverrideKey): number {
  switch (k) {
    case 'areaPerPerson':
      return p.occupancy.areaPerPerson;
    case 'sensiblePerPerson':
      return p.occupancy.sensiblePerPerson;
    case 'latentPerPerson':
      return p.occupancy.latentPerPerson;
    case 'lighting':
      return p.lighting.density;
    case 'equipment':
      return p.equipment.density;
    case 'dhwKWhPerM2':
      return p.dhw.annualKWhPerM2;
    case 'supplyAir':
      return p.ventilation.supplyPerArea;
    default:
      return p.control[k];
  }
}

function GainsGroup({ w, units }: { w: Workspace; units: UnitSystem }) {
  const { project, resolution } = w;
  const [which, setWhich] = useState(0);
  const i = Math.min(which, project.mix.length - 1);
  const entry = project.mix[i]!;
  const setOverride = (k: OverrideKey, v: number | null) =>
    w.setProject((p) => ({
      ...p,
      mix: p.mix.map((m, j) => {
        if (j !== i) return m;
        const overrides = { ...m.overrides };
        if (v === null) delete overrides[k];
        else overrides[k] = v;
        return { ...m, overrides };
      }),
      example: p.example.filter((x) => x !== `mix.${i}.${k}`),
    }));
  const resolved = project.zone ? resolveType(entry, project.zone) : null;
  return (
    <Group n={5} title={RAIL.gains} collapsible defaultOpen={false} status={<GroupStatus keys={groupKeys('gains', project)} sources={resolution.sources} />}>
      {project.mix.length > 1 && (
        <Select<string>
          label={RAIL.gainsFor}
          value={String(i)}
          options={project.mix.map((m, j) => ({
            value: String(j),
            label: buildingType(m.id).label,
          }))}
          onChange={(v) => setWhich(Number(v))}
        />
      )}
      {!resolved && <p className="note">{RAIL.needZone}</p>}
      {resolved &&
        GAIN_FIELDS.map((f) => {
          const source = resolution.sources[`mix.${i}.${f.key}`];
          const shown = source?.kind === 'missing' ? null : valueOf(resolved.params, f.key);
          return (
            <div key={`${i}-${f.key}`} className="field-with-reset">
              <NumberField
                label={LABEL_OF[f.key]}
                note={f.note}
                value={shown}
                units={units}
                quantity={f.quantity}
                min={f.min}
                max={f.max}
                onChange={(v) => setOverride(f.key, v)}
                chip={<SourceChip source={source} />}
              />
              {entry.overrides[f.key] !== undefined && (
                <button type="button" className="link-button" onClick={() => setOverride(f.key, null)}>
                  {RAIL.reset}
                </button>
              )}
            </div>
          );
        })}
      <NumberField
        label={RAIL.dhwSupply}
        value={project.dhwSupplyC ?? 60}
        units={units}
        quantity="temperature"
        min={40}
        max={90}
        onChange={(v) =>
          w.setProject((p) => ({
            ...p,
            dhwSupplyC: v,
            example: p.example.filter((k) => k !== 'dhwSupplyC'),
          }))
        }
        chip={<SourceChip source={resolution.sources['dhwSupplyC']} />}
      />
    </Group>
  );
}

// -------------------------------------------------------------- weather

function WeatherGroup({ w, units }: { w: Workspace; units: UnitSystem }) {
  const fileId = useId();
  const [over, setOver] = useState(false);
  const { mode, weather, place, ddy, epw } = w;
  const last = lastCompleteYear();
  const options: readonly {
    mode: 'current' | 'actual' | 'file';
    label: string;
    note: string;
  }[] = [
    { mode: 'current', label: RAIL.current, note: RAIL.currentNote },
    {
      mode: 'actual',
      label: RAIL.actual,
      note: `${FIRST_ARCHIVE_YEAR}–${last}`,
    },
    { mode: 'file', label: RAIL.file, note: RAIL.fileNote },
  ];
  const onFiles = (files: FileList | null) => {
    for (const f of files ? [...files] : []) void w.dropFile(f);
  };
  return (
    <Group
      n={6}
      title={RAIL.weather}
      status={<span className="group-status">{mode === 'sample' ? SOURCE_CHIPS.example : mode === 'current' ? RAIL.weatherDefault : ''}</span>}
    >
      <div className="weather-options" role="group" aria-label={RAIL.weather}>
        {options.map((o) => (
          <button key={o.mode} type="button" className="weather-option" aria-pressed={mode === o.mode} onClick={() => w.setMode(o.mode)}>
            <span>{o.label}</span>
            <span className="weather-note">{o.note}</span>
          </button>
        ))}
      </div>
      {mode === 'actual' && (
        <NumberField
          label={RAIL.yearLabel}
          value={w.actualYear}
          units={units}
          display={UNITLESS}
          integer
          min={FIRST_ARCHIVE_YEAR}
          max={last}
          onChange={(v) => v !== null && w.setActualYear(v)}
        />
      )}
      <p className="note" role="status">
        {mode === 'sample'
          ? RAIL.sample
          : weather.status === 'loading'
            ? RAIL.loading
            : weather.status === 'error'
              ? RAIL.weatherFailed(weather.message ?? '')
              : weather.year
                ? weather.year.label
                : mode === 'file' || !place
                  ? RAIL.needLocation
                  : ''}
      </p>
      {weather.months && <p className="note">{RAIL.months(weather.months)}</p>}
      {mode === 'file' && epw && epw.file.problems.length > 0 && <p className="note">{epw.file.problems.join(' ')}</p>}
      <label
        htmlFor={fileId}
        className={over ? 'drop drop-over' : 'drop'}
        onDragOver={(e) => {
          e.preventDefault();
          setOver(true);
        }}
        onDragLeave={() => setOver(false)}
        onDrop={(e) => {
          e.preventDefault();
          setOver(false);
          onFiles(e.dataTransfer.files);
        }}
      >
        <span>{RAIL.drop}</span>
        <span className="drop-button">{RAIL.chooseFile}</span>
        <input id={fileId} className="visually-hidden" type="file" accept=".epw,.ddy" multiple onChange={(e) => onFiles(e.target.files)} />
      </label>
      {ddy && (
        <p className="note">
          {RAIL.ddyLoaded(ddy.file.all.length)} ·{' '}
          <button type="button" className="link-button" onClick={w.removeDdy}>
            {RAIL.removeDdy}
          </button>
        </p>
      )}
    </Group>
  );
}

export const STEPS = [
  { id: 'location', label: RAIL.steps.location },
  { id: 'building', label: RAIL.steps.building },
  { id: 'geometry', label: RAIL.steps.geometry },
  { id: 'envelope', label: RAIL.steps.envelope },
  { id: 'gains', label: RAIL.steps.gains },
  { id: 'weather', label: RAIL.steps.weather },
] as const;

/** Whether a step has everything it needs: no missing value, the mix adds up, a place and its weather. */
export function stepDone(w: Workspace, i: number): boolean {
  const id = STEPS[i]!.id;
  if (id === 'location') return w.place !== null && w.project.zone !== null;
  if (id === 'building') return w.resolution.mixProblem === null;
  if (id === 'weather') return w.weather.status === 'ready';
  return !groupKeys(id, w.project).some((k) => w.resolution.blocking.includes(k));
}

function groupAt(i: number, w: Workspace, units: UnitSystem) {
  switch (STEPS[i]!.id) {
    case 'location':
      return <LocationGroup w={w} />;
    case 'building':
      return <BuildingGroup w={w} units={units} />;
    case 'geometry':
      return <GeometryGroup w={w} units={units} />;
    case 'envelope':
      return <EnvelopeGroup w={w} units={units} />;
    case 'gains':
      return <GainsGroup w={w} units={units} />;
    case 'weather':
      return <WeatherGroup w={w} units={units} />;
  }
}

function RailActions({ w }: { w: Workspace }) {
  return (
    <>
      <div className="rail-actions">
        <button type="button" className="btn" onClick={w.loadExample}>
          {RAIL.example}
        </button>
        <button type="button" className="btn btn-quiet" onClick={w.clear}>
          {RAIL.clear}
        </button>
      </div>
      {w.project.example.length > 0 && <p className="note">{RAIL.exampleNote}</p>}
    </>
  );
}

/** The rail: every group on a desk; one group, `step`, in the phone's sheet. */
export function InputRail({ w, units, step }: { w: Workspace; units: UnitSystem; step?: number }) {
  if (step !== undefined) {
    return (
      <Stepped.Provider value={true}>
        <div className="rail rail-stepped">
          {step === 0 && <RailActions w={w} />}
          {groupAt(step, w, units)}
        </div>
      </Stepped.Provider>
    );
  }
  return (
    <aside className="rail" aria-label={RAIL.label}>
      <RailActions w={w} />
      {STEPS.map((_, i) => (
        <Fragment key={i}>{groupAt(i, w, units)}</Fragment>
      ))}
    </aside>
  );
}
