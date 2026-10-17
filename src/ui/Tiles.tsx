/**
 * The eight headline tiles (PLAN §7, the mockup's top row). Headline peaks
 * are design-day values; the 8760's highest hour is the coincident subline
 * (rule 5). The cooling design day waits for ASHRAE's tables and says so
 * rather than promoting the coincident peak. DHW is its own tile with one
 * peak; process cooling is the v2 placeholder (rule 6).
 */
import type { ReactNode } from 'react';

import { TILES as T } from '../config/copy';
import type { Metrics } from '../engine/metrics';
import { format, LABELS, withUnit } from '../model/units';
import type { Quantity, UnitSystem } from '../model/units';

function Value({ q, si, units, digits }: { q: Quantity; si: number; units: UnitSystem; digits?: number }) {
  return (
    <p className="tile-value">
      {format(q, si, units, digits)} <span className="tile-unit">{LABELS[units][q]}</span>
    </p>
  );
}

function Tile({ series, label, children }: { series: 'heat' | 'cool' | 'dhw' | 'sim' | 'none'; label: string; children: ReactNode }) {
  return (
    <li className={`tile tile-${series}`}>
      <h3 className="tile-label">{label}</h3>
      {children}
    </li>
  );
}

const perArea = (wh: number, gfa: number) => wh / 1000 / gfa;

export function Tiles({ m, coolingDesign, units }: { m: Metrics; coolingDesign: boolean; units: UnitSystem }) {
  const heat = m.heating;
  const cool = m.cooling;
  return (
    <ul className="tiles" aria-label={T.label}>
      <Tile series="heat" label={T.peakHeating}>
        <Value q="load" si={heat.peak} units={units} />
        <p className="tile-sub">
          {T.designDay} · {T.coincident(withUnit('load', heat.coincident.value, units))}
        </p>
      </Tile>
      <Tile series="cool" label={T.peakCooling}>
        {coolingDesign ? <Value q="coolingLoad" si={cool.peak} units={units} /> : <p className="tile-value">—</p>}
        <p className="tile-sub">
          {coolingDesign ? T.designDay : T.awaitingTables} · {T.coincident(withUnit('coolingLoad', cool.coincident.value, units))}
        </p>
      </Tile>
      <Tile series="heat" label={T.annualHeating}>
        <Value q="energy" si={heat.annual} units={units} />
        <p className="tile-sub">{withUnit('energyIntensity', perArea(heat.annual, m.gfa), units)}</p>
      </Tile>
      <Tile series="cool" label={T.annualCooling}>
        <Value q="energy" si={cool.annual} units={units} />
        <p className="tile-sub">{withUnit('energyIntensity', perArea(cool.annual, m.gfa), units)}</p>
      </Tile>
      <Tile series="dhw" label={T.dhw}>
        <Value q="load" si={m.dhw.peak.value} units={units} />
        <p className="tile-sub">{T.dhwPeak(withUnit('energy', m.dhw.annual, units))}</p>
      </Tile>
      <Tile series="none" label={T.process}>
        <p className="tile-value">—</p>
        <p className="tile-sub">{T.processSoon}</p>
      </Tile>
      <Tile series="sim" label={T.simultaneous}>
        <p className="tile-value">
          {m.simultaneous.hours.toLocaleString('en-US')} <span className="tile-unit">{T.hours}</span>
        </p>
        <p className="tile-sub">{T.overlap(withUnit('energy', m.simultaneous.annual, units))}</p>
      </Tile>
      <Tile series="sim" label={T.hrc}>
        {m.hrc ? (
          <>
            <Value q="coolingLoad" si={m.hrc.capacity} units={units} />
            <p className="tile-sub">{T.hrcHours(m.hrc.fullHours.toLocaleString('en-US'))}</p>
          </>
        ) : (
          <>
            <p className="tile-value">—</p>
            <p className="tile-sub">{T.noSimultaneous}</p>
          </>
        )}
      </Tile>
    </ul>
  );
}
