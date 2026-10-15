/**
 * The Learn tab: the method with this building's own numbers when there is a
 * run, every source, and the scope and limitations — which appear nowhere
 * else in the tool (rule 9).
 */
import { HOURS_PER_YEAR, MONTH_START_DAY } from '@peasestudio/weather';

import { LEARN_COPY as C, TERM_LABELS } from '../config/copy';
import { LEARN, SOURCES } from '../education/learn';
import type { Metrics } from '../engine/metrics';
import type { Profile } from '../engine/run';
import type { DesignDays } from '../engine/rts/designDays';
import type { BuildingInput } from '../model/types';
import { ORIENTATIONS } from '../model/types';
import { format, LABELS, withUnit } from '../model/units';
import type { UnitSystem } from '../model/units';

export interface LearnBuilding {
  readonly input: BuildingInput;
  readonly profile: Profile;
  readonly design: DesignDays;
  readonly metrics: Metrics;
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** "Jan 21 06:00" for an hour index of the year (the hour's end). */
export function hourLabel(i: number): string {
  const day = Math.floor(i / 24);
  let m = 11;
  while (MONTH_START_DAY[m]! > day) m--;
  const end = (i % 24) + 1;
  return `${MONTHS[m]} ${day - MONTH_START_DAY[m]! + 1} ${String(end).padStart(2, '0')}:00`;
}

function BuildingNumbers({ b, units }: { b: LearnBuilding; units: UnitSystem }) {
  const s = b.profile.surfaces;
  const e = b.input.envelope;
  const sum = (f: (o: (typeof ORIENTATIONS)[number]) => number) => ORIENTATIONS.reduce((a, o) => a + f(o), 0);
  const rows: [string, number, number][] = [
    [C.walls, sum((o) => s.wallOpaque[o]), e.uWall],
    [C.windows, sum((o) => s.window[o]), e.uWindow],
    [C.roof, s.roof, e.uRoof],
    [C.ground, s.ground, e.uGround],
  ];
  const m = b.metrics;
  return (
    <section className="learn-building" aria-labelledby="learn-building">
      <h3 id="learn-building">{C.buildingHeading}</h3>
      <table className="learn-table">
        <caption>{C.envelope}</caption>
        <thead>
          <tr>
            <th scope="col">{C.surface}</th>
            <th scope="col">{`${C.area} (${LABELS[units].area})`}</th>
            <th scope="col">{`${C.u} (${LABELS[units].uValue})`}</th>
            <th scope="col">{`${C.ua} (${LABELS[units].conductance})`}</th>
          </tr>
        </thead>
        <tbody>
          {rows.map(([name, area, u]) => (
            <tr key={name}>
              <th scope="row">{name}</th>
              <td>{format('area', area, units, 0)}</td>
              <td>{format('uValue', u, units, 3)}</td>
              <td>{format('conductance', u * area, units, 0)}</td>
            </tr>
          ))}
        </tbody>
      </table>

      <table className="learn-table">
        <caption>{C.heatingDesign}</caption>
        <thead>
          <tr>
            <th scope="col">{C.term}</th>
            <th scope="col">{`${C.load} (${LABELS[units].load})`}</th>
          </tr>
        </thead>
        <tbody>
          {Object.entries(b.design.heating.components).map(([id, w]) => (
            <tr key={id}>
              <th scope="row">{TERM_LABELS[id as keyof typeof TERM_LABELS]}</th>
              <td>{format('load', w!, units, 0)}</td>
            </tr>
          ))}
        </tbody>
      </table>

      <table className="learn-table">
        <caption>{C.peaks}</caption>
        <thead>
          <tr>
            <th scope="col" />
            <th scope="col">{C.designDay}</th>
            <th scope="col">{C.coincident}</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <th scope="row">{C.heating}</th>
            <td>{withUnit('load', m.heating.designDay!.value, units, 0)}</td>
            <td>{`${withUnit('load', m.heating.coincident.value, units, 0)} · ${hourLabel(m.heating.coincident.hour)}`}</td>
          </tr>
          <tr>
            <th scope="row">{C.cooling}</th>
            <td>{m.cooling.designDay ? withUnit('coolingLoad', m.cooling.designDay.value, units, 0) : C.awaitingTables}</td>
            <td>{`${withUnit('coolingLoad', m.cooling.coincident.value, units, 0)} · ${hourLabel(m.cooling.coincident.hour % HOURS_PER_YEAR)}`}</td>
          </tr>
        </tbody>
      </table>
    </section>
  );
}

export function LearnPanel({ units, building }: { units: UnitSystem; building?: LearnBuilding | undefined }) {
  return (
    <article className="learn" aria-labelledby="learn-heading">
      <h2 id="learn-heading" className="display">
        {C.heading}
      </h2>
      {building && <BuildingNumbers b={building} units={units} />}
      {LEARN.map((section) => (
        <section key={section.id} id={`learn-${section.id}`} className="learn-section">
          <h3>{section.title}</h3>
          {section.paragraphs.map((p, i) => (
            <p key={i}>{typeof p === 'function' ? p(units) : p}</p>
          ))}
        </section>
      ))}
      <section className="learn-section">
        <h3>{C.sourcesHeading}</h3>
        <ol className="sources">
          {Object.entries(SOURCES).map(([id, text]) => (
            <li key={id} id={`source-${id}`}>
              {text}
            </li>
          ))}
        </ol>
      </section>
    </article>
  );
}
