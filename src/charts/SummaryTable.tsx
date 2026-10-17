/**
 * The summary (PLAN §7, the mockup's table): heating and cooling side by
 * side. Headline peaks are design-day values and the coincident peak is its
 * own row (rule 5); DHW sits in the heating column with cooling blank, and
 * process cooling is the "—" placeholder (rule 6).
 */
import { useState } from 'react';

import { CHARTS as C, SUMMARY as S } from '../config/copy';
import type { Metrics } from '../engine/metrics';
import { withUnit } from '../model/units';
import type { UnitSystem } from '../model/units';
import { hourLabel } from '../ui/LearnPanel';

type Row = readonly [string, string, string, string];

export function summaryRows(m: Metrics, coolingDesign: boolean, units: UnitSystem): Row[] {
  const gfa = m.gfa;
  const perArea = (wh: number) => wh / 1000 / gfa;
  const n = (v: number) => Math.round(v).toLocaleString('en-US');
  const rows: Row[] = [
    [S.designPeak, withUnit('load', m.heating.peak, units), coolingDesign ? withUnit('coolingLoad', m.cooling.peak, units) : S.awaiting, S.designPeakNote],
    [
      S.coincident,
      withUnit('load', m.heating.coincident.value, units),
      withUnit('coolingLoad', m.cooling.coincident.value, units),
      S.coincidentNote(hourLabel(m.heating.coincident.hour), hourLabel(m.cooling.coincident.hour)),
    ],
    [
      S.intensity,
      withUnit('loadIntensity', m.heating.peak / gfa, units),
      withUnit('coolingIntensity', m.cooling.peak / gfa, units),
      S.intensityNote(coolingDesign ? S.basisDesign : S.basisMixed),
    ],
    [
      S.annual,
      `${withUnit('energy', m.heating.annual, units)} · ${withUnit('energyIntensity', perArea(m.heating.annual), units)}`,
      `${withUnit('energy', m.cooling.annual, units)} · ${withUnit('energyIntensity', perArea(m.cooling.annual), units)}`,
      S.annualNote,
    ],
    [S.hours, n(m.heating.hoursWithLoad), n(m.cooling.hoursWithLoad), S.hoursNote],
    [S.eflh, n(m.heating.equivalentFullLoadHours), n(m.cooling.equivalentFullLoadHours), S.eflhNote],
    [S.simultaneous, `${n(m.simultaneous.hours)} ${C.hours}`, withUnit('energy', m.simultaneous.annual, units), S.simultaneousNote],
    [S.dhw, withUnit('load', m.dhw.peak.value, units), '', S.dhwNote(withUnit('energy', m.dhw.annual, units))],
    [S.process, '', '—', S.processNote],
    m.hrc
      ? [
          S.hrc,
          withUnit('coolingLoad', m.hrc.capacity, units),
          `${withUnit('energy', m.hrc.recovered, units)}/yr`,
          S.hrcNote(n(m.hrc.fullHours), n(m.hrc.equivalentFullLoadHours)),
        ]
      : [S.hrc, '—', '—', C.hrcNone],
    [S.balance, `${Math.round(m.loadBalance.heating * 100)}%`, `${Math.round(m.loadBalance.cooling * 100)}%`, S.balanceNote],
  ];
  if (m.stock) {
    const band = m.stock.band;
    rows.push([
      S.stock,
      S.verdict[m.stock.heating],
      S.verdict[m.stock.cooling],
      band
        ? S.stockNote(
            `${withUnit('energyIntensity', band.heating[0], units)}–${withUnit('energyIntensity', band.heating[1], units)}`,
            `${withUnit('energyIntensity', band.cooling[0], units)}–${withUnit('energyIntensity', band.cooling[1], units)}`,
          )
        : S.verdict['no-band'],
    ]);
  } else rows.push([S.stock, '', '', S.noStock]);
  return rows;
}

export function SummaryTable({ m, coolingDesign, units }: { m: Metrics; coolingDesign: boolean; units: UnitSystem }) {
  const rows = summaryRows(m, coolingDesign, units);
  const [copied, setCopied] = useState(false);
  const head = [C.metric, C.heating, C.cooling, C.note];
  return (
    <section className="chart-card summary" aria-labelledby="summary-title">
      <div className="chart-head">
        <h3 id="summary-title" className="chart-title display">
          {C.summary}
        </h3>
        <div className="chart-controls">
          <button
            type="button"
            className="btn btn-small"
            onClick={() => {
              const tsv = [head, ...rows].map((r) => r.join('\t')).join('\n');
              void navigator.clipboard?.writeText(tsv).then(() => {
                setCopied(true);
                setTimeout(() => setCopied(false), 1500);
              });
            }}
          >
            {copied ? C.copied : C.copyTable}
          </button>
        </div>
      </div>
      <div className="table-scroll">
        <table className="summary-table">
          <thead>
            <tr>
              <th scope="col">{head[0]}</th>
              <th scope="col" className="col-heat">
                {head[1]}
              </th>
              <th scope="col" className="col-cool">
                {head[2]}
              </th>
              <th scope="col">{head[3]}</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r[0]}>
                <th scope="row">{r[0]}</th>
                <td data-label={head[1]}>{r[1]}</td>
                <td data-label={head[2]}>{r[2]}</td>
                <td className="summary-note">{r[3]}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
