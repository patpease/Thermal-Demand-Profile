/**
 * Design days (rule 5, the headline peaks): the heating day by ASHRAE's
 * steady state, flat by definition, and the cooling day by RTS, which waits
 * for the Ch. 18 tables and says so in its own panel. Simple draws the
 * totals; Detailed the grouped terms, which sum to them (rule 3).
 */
import { useMemo, useState } from 'react';

import { CHARTS as C } from '../config/copy';
import type { Profile } from '../engine/run';
import { designDaySeries } from '../engine/series';
import type { View } from '../engine/series';
import type { DesignDays } from '../engine/rts/designDays';
import { LABELS, toDisplay, withUnit } from '../model/units';
import type { Quantity, UnitSystem } from '../model/units';
import { bandPath, ChartCard, layerPaint, linePath, stepped, useTooltip } from './ChartCard';
import type { LegendItem, TipLine } from './ChartCard';
import { groupLayers, MONTH_NAMES, niceTicks, stackTops } from './data';
import type { Layer } from './data';
import { COMPACT_BELOW } from './useWidth';

export function Segmented<T extends string>(props: { label: string; value: T; options: readonly { value: T; label: string }[]; onChange: (v: T) => void }) {
  return (
    <div className="segmented segmented-small" role="group" aria-label={props.label}>
      {props.options.map((o) => (
        <button key={o.value} type="button" aria-pressed={props.value === o.value} onClick={() => props.onChange(o.value)}>
          {o.label}
        </button>
      ))}
    </div>
  );
}

export const VIEW_OPTIONS = [
  { value: 'simple' as const, label: C.simple },
  { value: 'detailed' as const, label: C.detailed },
];

const AXIS = 52;

/** Words into lines of at most `chars` (SVG text does not wrap; an export cannot use HTML). */
export function wrapText(text: string, chars: number): string[] {
  const lines: string[] = [''];
  for (const w of text.split(' ')) {
    const line = lines[lines.length - 1]!;
    if (line && line.length + 1 + w.length > chars) lines.push(w);
    else lines[lines.length - 1] = line ? `${line} ${w}` : w;
  }
  return lines;
}

/** One 24-hour stacked panel, drawn into a <g> at (x0, y0). */
export function DayPanel(props: {
  x0: number;
  y0: number;
  width: number;
  height: number;
  side: 'heat' | 'cool';
  layers: readonly Layer[] | null;
  total: readonly number[];
  quantity: Quantity;
  units: UnitSystem;
  top: number;
  ticks: readonly number[];
  hover: number | null;
}) {
  const { x0, y0, width, height, units, quantity } = props;
  const plotW = width - AXIS;
  const x = (h: number) => x0 + AXIS + (h / 24) * plotW;
  const y = (w: number) => y0 + height - (toDisplay(quantity, Math.max(0, w), units) / props.top) * height;
  const total = stepped(props.total);
  const xs = total.at.map(x);
  const base = xs.map(() => y0 + height);
  const layers = props.layers;
  const tops = layers ? stackTops(layers, 24) : [];
  return (
    <g>
      {props.ticks.map((t) => (
        <g key={t}>
          <line className="grid" x1={x0 + AXIS} x2={x0 + width} y1={y0 + height - (t / props.top) * height} y2={y0 + height - (t / props.top) * height} />
          <text className="tick" x={x0 + AXIS - 6} y={y0 + height - (t / props.top) * height + 4} textAnchor="end">
            {t.toLocaleString('en-US')}
          </text>
        </g>
      ))}
      <text className="tick" x={x0 + AXIS - 6} y={y0 - 12} textAnchor="end">
        {LABELS[units][quantity]}
      </text>
      {layers ? (
        tops.map((t, k) => {
          const below = k === 0 ? base : stepped(tops[k - 1]!).v.map(y);
          const above = stepped(t).v.map(y);
          return <path key={layers[k]!.id} className={`fill-${layerPaint(props.side, k, layers.length)} layer`} d={bandPath(xs, above, below)} />;
        })
      ) : (
        <>
          <path className={`fill-${props.side} wash`} d={bandPath(xs, total.v.map(y), base)} />
          <path className={`stroke-${props.side} line`} d={linePath(xs, total.v.map(y))} />
        </>
      )}
      <line className="axis" x1={x0 + AXIS} x2={x0 + width} y1={y0 + height} y2={y0 + height} />
      {[0, 6, 12, 18, 24].map((h) => (
        <text key={h} className="tick" x={x(h)} y={y0 + height + 16} textAnchor={h === 0 ? 'start' : h === 24 ? 'end' : 'middle'}>
          {String(h).padStart(2, '0')}
        </text>
      ))}
      {props.hover !== null && <line className="crosshair" x1={x(props.hover + 0.5)} x2={x(props.hover + 0.5)} y1={y0} y2={y0 + height} />}
    </g>
  );
}

export function tipLines(
  side: 'heat' | 'cool',
  layers: readonly Layer[] | null,
  total: readonly number[],
  h: number,
  q: Quantity,
  units: UnitSystem,
  label: string,
): TipLine[] {
  const lines: TipLine[] = [{ value: withUnit(q, total[h]!, units), label, role: side }];
  if (layers)
    [...layers]
      .reverse()
      .forEach((l, k) => lines.push({ value: withUnit(q, l.values[h]!, units), label: C.groups[l.id], role: layerPaint(side, layers.length - 1 - k, layers.length) }));
  return lines;
}

export function DesignDayChart({
  design,
  profile,
  units,
  exportSubtitle,
}: {
  design: DesignDays;
  profile: Profile;
  units: UnitSystem;
  exportSubtitle?: string;
}) {
  const [view, setView] = useState<View>('simple');
  const series = useMemo(() => designDaySeries(design, profile), [design, profile]);
  const { tip, show, hide } = useTooltip();
  const [hover, setHover] = useState<number | null>(null);
  const heatLayers = view === 'detailed' ? groupLayers(series.heating.components, 24) : null;
  const cool = series.cooling;
  const coolLayers = cool && view === 'detailed' ? groupLayers(cool.components, 24) : null;
  const hq: Quantity = 'load';
  const cq: Quantity = 'coolingLoad';
  const hTicks = niceTicks(toDisplay(hq, Math.max(...series.heating.total), units), 4);
  const cTicks = cool ? niceTicks(toDisplay(cq, Math.max(...cool.total), units), 4) : [0, 1];
  const coolingBasis = cool
    ? C.designCoolingBasis(
        MONTH_NAMES[cool.month - 1]!,
        withUnit('temperature', design.conditions.cooling.find((d) => d.month === cool.month)?.maxDryBulb ?? NaN, units, 1),
      )
    : C.designCoolingAwaiting;
  const subtitle = C.designSubtitle(C.designHeatingBasis(withUnit('temperature', design.heating.outdoor, units, 1)), coolingBasis);
  const legend: LegendItem[] =
    view === 'simple'
      ? [
          { label: C.heating, role: 'heat', key: 'rect' },
          { label: C.cooling, role: 'cool', key: 'rect' },
        ]
      : [
          ...(heatLayers ?? []).map((l, k) => ({ label: `${C.heating}: ${C.groups[l.id]}`, role: layerPaint('heat', k, heatLayers!.length), key: 'rect' as const })),
          ...(coolLayers ?? []).map((l, k) => ({ label: `${C.cooling}: ${C.groups[l.id]}`, role: layerPaint('cool', k, coolLayers!.length), key: 'rect' as const })),
        ];
  const rows = Array.from({ length: 24 }, (_, h) => [
    C.hourOf(h),
    withUnit(hq, series.heating.total[h]!, units),
    cool ? withUnit(cq, cool.total[h]!, units) : '—',
  ]);
  return (
    <ChartCard
      id="design-days"
      title={C.designDays}
      subtitle={subtitle}
      exportSubtitle={exportSubtitle}
      controls={<Segmented label={C.view} value={view} options={VIEW_OPTIONS} onChange={setView} />}
      legend={legend}
      table={{ caption: C.designTable, head: [C.hour, C.designHeatingPanel, C.designCoolingPanel], rows }}
    >
      {(width) => {
        const compact = width < COMPACT_BELOW;
        const gap = 28;
        const panelW = compact ? width : (width - gap) / 2;
        const ph = 180;
        const header = 40;
        const panelH = header + ph + 24;
        const height = compact ? panelH * 2 + 12 : panelH;
        const coolX = compact ? 0 : panelW + gap;
        const coolY = compact ? panelH + 12 : 0;
        const onMove = (e: React.PointerEvent<SVGRectElement>, which: 'heat' | 'cool') => {
          const r = e.currentTarget.getBoundingClientRect();
          const h = Math.max(0, Math.min(23, Math.floor(((e.clientX - r.left) / r.width) * 24)));
          setHover(h);
          const svg = e.currentTarget.ownerSVGElement!.getBoundingClientRect();
          const lines =
            which === 'heat'
              ? tipLines('heat', heatLayers, series.heating.total, h, hq, units, C.heating)
              : cool
                ? tipLines('cool', coolLayers, cool.total, h, cq, units, C.cooling)
                : [];
          if (lines.length) show({ x: e.clientX - svg.left, y: e.clientY - svg.top, flip: e.clientX - svg.left > width / 2, title: C.hourOf(h), lines });
        };
        const leave = () => {
          setHover(null);
          hide();
        };
        return (
          <div className="chart-frame">
            <svg className="chart-svg" width={width} height={height} viewBox={`0 0 ${width} ${height}`} role="img" aria-label={C.designDays}>
              <text className="panel-title" x={0} y={14}>
                {C.designHeatingPanel}
              </text>
              <DayPanel
                x0={0}
                y0={header}
                width={panelW}
                height={ph}
                side="heat"
                layers={heatLayers}
                total={series.heating.total}
                quantity={hq}
                units={units}
                top={hTicks[hTicks.length - 1]!}
                ticks={hTicks}
                hover={hover}
              />
              <rect className="hit" x={AXIS} y={header} width={panelW - AXIS} height={ph} onPointerMove={(e) => onMove(e, 'heat')} onPointerLeave={leave} />
              <text className="panel-title" x={coolX} y={coolY + 14}>
                {C.designCoolingPanel}
              </text>
              {cool ? (
                <>
                  <DayPanel
                    x0={coolX}
                    y0={coolY + header}
                    width={panelW}
                    height={ph}
                    side="cool"
                    layers={coolLayers}
                    total={cool.total}
                    quantity={cq}
                    units={units}
                    top={cTicks[cTicks.length - 1]!}
                    ticks={cTicks}
                    hover={hover}
                  />
                  <rect
                    className="hit"
                    x={coolX + AXIS}
                    y={coolY + header}
                    width={panelW - AXIS}
                    height={ph}
                    onPointerMove={(e) => onMove(e, 'cool')}
                    onPointerLeave={leave}
                  />
                </>
              ) : (
                <g>
                  <rect className="placeholder-box" x={coolX} y={coolY + header} width={panelW} height={ph} rx="6" />
                  {wrapText(C.designCoolingWaits, Math.floor((panelW - 32) / 7.4)).map((line, i, all) => (
                    <text
                      key={i}
                      className="placeholder-text"
                      x={coolX + panelW / 2}
                      y={coolY + header + ph / 2 + (i - (all.length - 1) / 2) * 17 + 4}
                      textAnchor="middle"
                    >
                      {line}
                    </text>
                  ))}
                </g>
              )}
            </svg>
            {tip}
          </div>
        );
      }}
    </ChartCard>
  );
}
