/**
 * Typical days by month (PLAN §6, §7): the hour-of-day mean of each month,
 * weekdays and weekends apart, twelve small multiples on ONE shared scale so
 * months compare by height. Simple: heating, cooling and hot water (dashed)
 * as lines. Detailed: cooling's groups stacked above the line and heating's
 * below, one scale, layers summing to the totals.
 */
import { useMemo, useState } from 'react';

import { CHARTS as C } from '../config/copy';
import type { Profile } from '../engine/run';
import { typicalSeries } from '../engine/series';
import type { View } from '../engine/series';
import type { DayType } from '../engine/typical';
import { LABELS, toDisplay, withUnit } from '../model/units';
import type { UnitSystem } from '../model/units';
import { bandPath, ChartCard, layerPaint, linePath, stepped, useTooltip } from './ChartCard';
import type { LegendItem, TipLine } from './ChartCard';
import { groupLayers, MONTH_NAMES, niceTicks, stackTops } from './data';
import type { Layer } from './data';
import { Segmented, VIEW_OPTIONS } from './DesignDayChart';

const DAY_OPTIONS = [
  { value: 'weekday' as const, label: C.weekday },
  { value: 'weekend' as const, label: C.weekend },
];

export function TypicalDays({
  profile,
  firstWeekday,
  units,
  exportSubtitle,
}: {
  profile: Profile;
  firstWeekday: number;
  units: UnitSystem;
  exportSubtitle?: string;
}) {
  const [view, setView] = useState<View>('simple');
  const [day, setDay] = useState<DayType>('weekday');
  const s = useMemo(() => typicalSeries(profile, firstWeekday, day, view), [profile, firstWeekday, day, view]);
  const { tip, show, hide } = useTooltip();
  const [hover, setHover] = useState<{ m: number; h: number } | null>(null);

  const layers = useMemo(() => {
    if (!s.components) return null;
    return Array.from({ length: 12 }, (_, m) => {
      const pick = (c: Readonly<Partial<Record<string, readonly (readonly number[])[]>>>) =>
        Object.fromEntries(Object.entries(c).map(([k, v]) => [k, v![m]!])) as Parameters<typeof groupLayers>[0];
      return { heat: groupLayers(pick(s.components!.heating), 24), cool: groupLayers(pick(s.components!.cooling), 24) };
    });
  }, [s]);
  // Group ids present in any month, so a group keeps its paint across months.
  const order = (side: 'heat' | 'cool') => [...new Set((layers ?? []).flatMap((x) => x[side].map((l) => l.id)))];
  const heatOrder = order('heat');
  const coolOrder = order('cool');
  const paintOf = (side: 'heat' | 'cool', id: Layer['id']) => {
    const order = side === 'heat' ? heatOrder : coolOrder;
    return layerPaint(side, order.indexOf(id), order.length);
  };

  const peakOf = (rows: readonly (readonly number[])[]) => Math.max(0, ...rows.flat());
  const peak = view === 'simple' ? Math.max(peakOf(s.heating), peakOf(s.cooling), peakOf(s.dhw)) : Math.max(peakOf(s.heating), peakOf(s.cooling));
  const ticks = niceTicks(toDisplay('load', peak, units), view === 'simple' ? 2 : 1);
  const top = ticks[ticks.length - 1]!;

  const legend: LegendItem[] =
    view === 'simple'
      ? [
          { label: C.heating, role: 'heat', key: 'line' },
          { label: C.cooling, role: 'cool', key: 'line' },
          { label: C.dhwDashed, role: 'dhw', key: 'dash' },
        ]
      : [
          ...coolOrder.map((id) => ({ label: `${C.cooling}: ${C.groups[id]}`, role: paintOf('cool', id), key: 'rect' as const })),
          ...heatOrder.map((id) => ({ label: `${C.heating}: ${C.groups[id]}`, role: paintOf('heat', id), key: 'rect' as const })),
        ];
  const unit = LABELS[units].load;
  const rows = s.heating.flatMap((_, m) =>
    Array.from({ length: 24 }, (_, h) => [
      `${MONTH_NAMES[m]} ${C.hourOf(h)}`,
      withUnit('load', s.heating[m]![h]!, units),
      withUnit('load', s.cooling[m]![h]!, units),
      withUnit('load', s.dhw[m]![h]!, units),
    ]),
  );
  const subtitle = (view === 'simple' ? C.typicalSubtitle : C.typicalDetailedSubtitle)(withUnit('load', peak, units));

  return (
    <ChartCard
      id="typical-days"
      title={C.typical}
      subtitle={subtitle}
      exportSubtitle={exportSubtitle}
      controls={
        <>
          <Segmented label={C.dayType} value={day} options={DAY_OPTIONS} onChange={setDay} />
          <Segmented label={C.view} value={view} options={VIEW_OPTIONS} onChange={setView} />
        </>
      }
      legend={legend}
      table={{
        caption: C.typicalTable(day === 'weekday' ? C.weekday.toLowerCase() : C.weekend.toLowerCase()),
        head: [C.hour, C.heating, C.cooling, C.dhw],
        rows,
      }}
    >
      {(width) => {
        const cols = width >= 900 ? 6 : width >= 560 ? 4 : 2;
        const gap = 10;
        const cellW = (width - gap * (cols - 1)) / cols;
        const plotH = view === 'simple' ? 64 : 92;
        const cellH = plotH + 30;
        const rowsN = Math.ceil(12 / cols);
        const height = rowsN * cellH + (rowsN - 1) * gap + 14;
        const pad = 6;
        return (
          <div className="chart-frame">
            <svg className="chart-svg" width={width} height={height} viewBox={`0 0 ${width} ${height}`} role="img" aria-label={C.typical}>
              <text className="tick" x={0} y={10}>
                {`${C.month} · ${unit} · 0–${top.toLocaleString('en-US')}`}
              </text>
              {Array.from({ length: 12 }, (_, m) => {
                const cx = (m % cols) * (cellW + gap);
                const cy = 14 + Math.floor(m / cols) * (cellH + gap);
                const x = (h: number) => cx + pad + (h / 24) * (cellW - 2 * pad);
                const y0 = cy + 22;
                const mid = view === 'simple' ? y0 + plotH : y0 + plotH / 2;
                const scale = view === 'simple' ? plotH : plotH / 2;
                const yv = (w: number, sign = 1) => mid - sign * (toDisplay('load', Math.max(0, w), units) / top) * scale;
                const onMove = (e: React.PointerEvent<SVGRectElement>) => {
                  const r = e.currentTarget.getBoundingClientRect();
                  const h = Math.max(0, Math.min(23, Math.floor(((e.clientX - r.left) / r.width) * 24)));
                  setHover({ m, h });
                  const svg = e.currentTarget.ownerSVGElement!.getBoundingClientRect();
                  const lines: TipLine[] = [
                    { value: withUnit('load', s.heating[m]![h]!, units), label: C.heating, role: 'heat' },
                    { value: withUnit('load', s.cooling[m]![h]!, units), label: C.cooling, role: 'cool' },
                    { value: withUnit('load', s.dhw[m]![h]!, units), label: C.dhw, role: 'dhw', dash: true },
                  ];
                  show({
                    x: e.clientX - svg.left,
                    y: e.clientY - svg.top,
                    flip: e.clientX - svg.left > width / 2,
                    title: `${MONTH_NAMES[m]} · ${C.hourOf(h)}`,
                    lines,
                  });
                };
                const st = (v: readonly number[]) => stepped(v);
                const xs = st(s.heating[m]!).at.map(x);
                const base = xs.map(() => mid);
                const L = layers?.[m];
                return (
                  <g key={m}>
                    <rect className="mini-frame" x={cx} y={cy} width={cellW} height={cellH} rx="6" />
                    <text className="mini-title" x={cx + 8} y={cy + 15}>
                      {MONTH_NAMES[m]}
                    </text>
                    {view === 'simple' ? (
                      <>
                        <path
                          className="stroke-heat line"
                          d={linePath(
                            xs,
                            st(s.heating[m]!).v.map((v) => yv(v)),
                          )}
                        />
                        <path
                          className="stroke-cool line"
                          d={linePath(
                            xs,
                            st(s.cooling[m]!).v.map((v) => yv(v)),
                          )}
                        />
                        <path
                          className="stroke-dhw line dash"
                          d={linePath(
                            xs,
                            st(s.dhw[m]!).v.map((v) => yv(v)),
                          )}
                        />
                      </>
                    ) : (
                      L &&
                      (['cool', 'heat'] as const).map((side) => {
                        const tops = stackTops(L[side], 24);
                        const sign = side === 'cool' ? 1 : -1;
                        return tops.map((t, k) => (
                          <path
                            key={`${side}-${L[side][k]!.id}`}
                            className={`fill-${paintOf(side, L[side][k]!.id)} layer`}
                            d={bandPath(
                              xs,
                              st(t).v.map((v) => yv(v, sign)),
                              k === 0 ? base : st(tops[k - 1]!).v.map((v) => yv(v, sign)),
                            )}
                          />
                        ));
                      })
                    )}
                    <line className="axis" x1={cx + pad} x2={cx + cellW - pad} y1={mid} y2={mid} />
                    {hover?.m === m && <line className="crosshair" x1={x(hover.h + 0.5)} x2={x(hover.h + 0.5)} y1={y0} y2={y0 + plotH} />}
                    <rect className="hit" x={cx} y={y0} width={cellW} height={plotH} onPointerMove={onMove} onPointerLeave={() => (setHover(null), hide())} />
                  </g>
                );
              })}
            </svg>
            {tip}
          </div>
        );
      }}
    </ChartCard>
  );
}
