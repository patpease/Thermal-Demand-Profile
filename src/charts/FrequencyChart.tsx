/**
 * Load frequency and heat-recovery-chiller sizing (PLAN §7): a load duration
 * curve over the 8,760 hours, and for simultaneous load a capacity the user
 * can move — the shaded area is the heat a chiller of that size would move,
 * the dot the suggested size (engine/hrc.ts, the largest rectangle).
 */
import { useId, useMemo, useState } from 'react';

import { HOURS_PER_YEAR } from '@peasestudio/weather';

import { CHARTS as C } from '../config/copy';
import { hrcAt, suggestHrc } from '../engine/hrc';
import type { Profile } from '../engine/run';
import { LABELS, toDisplay, withUnit } from '../model/units';
import type { Quantity, UnitSystem } from '../model/units';
import { bandPath, ChartCard, columnPath, linePath, useTooltip } from './ChartCard';
import { loadBins, niceTicks, sampledCurve } from './data';
import { Segmented } from './DesignDayChart';
import { COMPACT_BELOW } from './useWidth';

type Curve = 'heating' | 'cooling' | 'simultaneous';
const OPTIONS = [
  { value: 'heating' as const, label: C.heating },
  { value: 'cooling' as const, label: C.cooling },
  { value: 'simultaneous' as const, label: C.simultaneous },
];
const ROLE = { heating: 'heat', cooling: 'cool', simultaneous: 'sim' } as const;
const Q: Record<Curve, Quantity> = { heating: 'load', cooling: 'coolingLoad', simultaneous: 'coolingLoad' };
const AXIS = 52;

export function FrequencyChart({ profile, units, exportSubtitle }: { profile: Profile; units: UnitSystem; exportSubtitle?: string }) {
  const [curve, setCurve] = useState<Curve>('simultaneous');
  const series = curve === 'heating' ? profile.heating : curve === 'cooling' ? profile.coolingTotal : profile.simultaneous;
  const sampled = useMemo(() => sampledCurve(series, 600), [series]);
  const bins = useMemo(() => loadBins(series), [series]);
  const suggested = useMemo(() => suggestHrc(profile.simultaneous), [profile]);
  const simPeak = useMemo(() => Math.max(0, ...profile.simultaneous), [profile]);
  const [capacity, setCapacity] = useState<number | null>(null);
  const cap = capacity ?? suggested?.capacity ?? 0;
  const point = useMemo(() => (curve === 'simultaneous' && cap > 0 ? hrcAt(profile.simultaneous, cap) : null), [curve, cap, profile]);
  const sliderId = useId();
  const { tip, show, hide } = useTooltip();
  const q = Q[curve];
  const peak = sampled.values[0]?.value ?? 0;
  const ticks = niceTicks(toDisplay(q, peak, units), 4);
  const top = ticks[ticks.length - 1]!;
  const deciles = Array.from({ length: 11 }, (_, k) => {
    const i = Math.min(sampled.hours - 1, Math.round((k / 10) * Math.max(0, sampled.hours - 1)));
    const v = sampled.values.reduce((best, p) => (Math.abs(p.hour - i) < Math.abs(best.hour - i) ? p : best), sampled.values[0] ?? { hour: 0, value: 0 });
    return [`${k * 10}%`, `${i.toLocaleString('en-US')} ${C.hours}`, withUnit(q, v.value, units)];
  });

  const pct = (v: number) => Math.round(v * 100);
  const binRows = bins.bins.map((b) => [
    C.binRange(pct(b.from), pct(b.to)),
    `${b.hours.toLocaleString('en-US')} ${C.hours}`,
    C.binLoads(withUnit(q, b.from * bins.peak, units), withUnit(q, b.to * bins.peak, units)),
  ]);
  const empty = curve === 'simultaneous' && !suggested;
  return (
    <ChartCard
      id="frequency"
      title={C.frequency}
      subtitle={C.frequencySubtitle[curve]}
      exportSubtitle={exportSubtitle}
      controls={<Segmented label={C.frequencySide} value={curve} options={OPTIONS} onChange={setCurve} />}
      table={{ caption: C.frequencyTable, head: ['', C.hour, LABELS[units][q]], rows: sampled.hours ? [...deciles, ...binRows] : [] }}
      below={
        curve === 'simultaneous' && suggested && point ? (
          <div className="hrc">
            <div className="hrc-slider">
              <label htmlFor={sliderId} className="field-label">
                {C.hrcCapacity}
              </label>
              <input
                id={sliderId}
                type="range"
                min={0}
                max={simPeak}
                step={simPeak / 400}
                value={cap}
                aria-valuetext={withUnit('coolingLoad', cap, units)}
                onChange={(e) => setCapacity(Number(e.target.value))}
              />
              <output htmlFor={sliderId} className="hrc-value">
                {withUnit('coolingLoad', cap, units)}
              </output>
            </div>
            <dl className="hrc-stats">
              <div>
                <dt>{C.hrcFull}</dt>
                <dd>
                  {point.fullHours.toLocaleString('en-US')} {C.hours}
                </dd>
              </div>
              <div>
                <dt>{C.hrcEflh}</dt>
                <dd>
                  {Math.round(point.equivalentFullLoadHours).toLocaleString('en-US')} {C.hours}
                </dd>
              </div>
              <div>
                <dt>{C.hrcRecovered}</dt>
                <dd>{withUnit('energy', point.recovered, units)}</dd>
              </div>
            </dl>
          </div>
        ) : undefined
      }
      note={
        curve === 'simultaneous' && suggested ? (
          <>
            {C.hrcSuggested(withUnit('coolingLoad', suggested.capacity, units))}{' '}
            {capacity !== null && (
              <button type="button" className="link-button" onClick={() => setCapacity(null)}>
                {C.hrcUseSuggested}
              </button>
            )}
          </>
        ) : undefined
      }
    >
      {(width) => {
        if (empty) return <p className="note">{C.hrcNone}</p>;
        const compact = width < COMPACT_BELOW;
        const plotW = width - AXIS - 8;
        const ph = compact ? 180 : 220;
        const y0 = 30;
        const binsTitle = y0 + ph + 48;
        const binsTop = binsTitle + 28;
        const bh = compact ? 90 : 110;
        const height = binsTop + bh + 44;
        const binTicks = niceTicks(Math.max(1, ...bins.bins.map((b) => b.hours)), 2);
        const binTop = binTicks[binTicks.length - 1]!;
        const slot = plotW / bins.bins.length;
        const barW = Math.min(24, slot - 6);
        const x = (hour: number) => AXIS + (hour / HOURS_PER_YEAR) * plotW;
        const y = (w: number) => y0 + ph - (toDisplay(q, Math.max(0, w), units) / top) * ph;
        const xs = sampled.values.map((p) => x(p.hour));
        const ys = sampled.values.map((p) => y(p.value));
        const base = xs.map(() => y0 + ph);
        const role = ROLE[curve];
        const onMove = (e: React.PointerEvent<SVGRectElement>) => {
          const r = e.currentTarget.getBoundingClientRect();
          const hour = Math.max(0, Math.min(HOURS_PER_YEAR - 1, Math.floor(((e.clientX - r.left) / r.width) * HOURS_PER_YEAR)));
          const p = sampled.values.reduce((best, v) => (Math.abs(v.hour - hour) < Math.abs(best.hour - hour) ? v : best), sampled.values[0]!);
          const svg = e.currentTarget.ownerSVGElement!.getBoundingClientRect();
          show({
            x: e.clientX - svg.left,
            y: e.clientY - svg.top,
            flip: e.clientX - svg.left > width / 2,
            title: `${hour.toLocaleString('en-US')} ${C.hours}`,
            lines: [
              { value: hour < sampled.hours ? withUnit(q, p.value, units) : withUnit(q, 0, units), label: OPTIONS.find((o) => o.value === curve)!.label, role },
            ],
          });
        };
        return (
          <div className="chart-frame">
            <svg className="chart-svg" width={width} height={height} viewBox={`0 0 ${width} ${height}`} role="img" aria-label={C.frequency}>
              {ticks.map((t) => (
                <g key={t}>
                  <line className="grid" x1={AXIS} x2={width - 8} y1={y0 + ph - (t / top) * ph} y2={y0 + ph - (t / top) * ph} />
                  <text className="tick" x={AXIS - 6} y={y0 + ph - (t / top) * ph + 4} textAnchor="end">
                    {t.toLocaleString('en-US')}
                  </text>
                </g>
              ))}
              <text className="tick" x={AXIS - 6} y={12} textAnchor="end">
                {LABELS[units][q]}
              </text>
              {point && (
                <path
                  className="fill-sim wash-strong"
                  d={bandPath(
                    xs,
                    sampled.values.map((p) => y(Math.min(p.value, cap))),
                    base,
                  )}
                />
              )}
              <path className={`fill-${role} wash`} d={bandPath(xs, ys, base)} />
              <path className={`stroke-${role} line`} d={linePath(xs, ys)} />
              {point && (
                <>
                  <line className="rule" x1={AXIS} x2={width - 8} y1={y(cap)} y2={y(cap)} />
                  <line className="rule" x1={x(point.fullHours)} x2={x(point.fullHours)} y1={y(cap)} y2={y0 + ph} />
                  <circle className="dot fill-sim" cx={x(point.fullHours)} cy={y(cap)} r="5" />
                </>
              )}
              <line className="axis" x1={AXIS} x2={width - 8} y1={y0 + ph} y2={y0 + ph} />
              {[0, sampled.hours, HOURS_PER_YEAR].map((h, i) =>
                // The middle label only where it clears both ends.
                i === 1 && (x(h) - x(0) < 90 || x(HOURS_PER_YEAR) - x(h) < 90) ? null : (
                  <text key={i} className="tick" x={x(h)} y={y0 + ph + 18} textAnchor={i === 0 ? 'start' : i === 2 ? 'end' : 'middle'}>
                    {i === 1
                      ? compact
                        ? `${h.toLocaleString('en-US')} ${C.hours}`
                        : C.hoursWithLoad(h.toLocaleString('en-US'))
                      : `${h.toLocaleString('en-US')} ${C.hours}`}
                  </text>
                ),
              )}
              <rect className="hit" x={AXIS} y={y0} width={plotW} height={ph} onPointerMove={onMove} onPointerLeave={hide} />
              <text className="panel-title" x={0} y={binsTitle}>
                {C.binsTitle}
              </text>
              {binTicks.map((t) => (
                <g key={`b${t}`}>
                  <line className="grid" x1={AXIS} x2={width - 8} y1={binsTop + bh - (t / binTop) * bh} y2={binsTop + bh - (t / binTop) * bh} />
                  <text className="tick" x={AXIS - 6} y={binsTop + bh - (t / binTop) * bh + 4} textAnchor="end">
                    {t.toLocaleString('en-US')}
                  </text>
                </g>
              ))}
              {bins.bins.map((b, k) => (
                <g key={k}>
                  <path className={`fill-${role}`} d={columnPath(AXIS + k * slot + (slot - barW) / 2, binsTop + bh, barW, (b.hours / binTop) * bh)} />
                  <rect
                    className="hit"
                    x={AXIS + k * slot}
                    y={binsTop}
                    width={slot}
                    height={bh}
                    onPointerMove={(e) => {
                      const svg = e.currentTarget.ownerSVGElement!.getBoundingClientRect();
                      show({
                        x: e.clientX - svg.left,
                        y: e.clientY - svg.top,
                        flip: e.clientX - svg.left > width / 2,
                        title: C.binRange(pct(b.from), pct(b.to)),
                        lines: [
                          {
                            value: `${b.hours.toLocaleString('en-US')} ${C.hours}`,
                            label: C.binLoads(withUnit(q, b.from * bins.peak, units), withUnit(q, b.to * bins.peak, units)),
                            role,
                          },
                        ],
                      });
                    }}
                    onPointerLeave={hide}
                  />
                </g>
              ))}
              <line className="axis" x1={AXIS} x2={width - 8} y1={binsTop + bh} y2={binsTop + bh} />
              {[0, 50, 100].map((v) => (
                <text key={v} className="tick" x={AXIS + (v / 100) * plotW} y={binsTop + bh + 16} textAnchor={v === 0 ? 'start' : v === 100 ? 'end' : 'middle'}>
                  {`${v}%`}
                </text>
              ))}
              <text className="tick" x={AXIS + plotW / 2} y={binsTop + bh + 32} textAnchor="middle">
                {C.binsAxis}
              </text>
            </svg>
            {tip}
          </div>
        );
      }}
    </ChartCard>
  );
}
