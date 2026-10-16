/**
 * The year (PLAN §7, the mockup's lead chart): each day's peak heating below
 * the line and cooling above it, simultaneous load over cooling, and under
 * it every hour of the year as a heat map. One axis, one unit (rule: no dual
 * axis); heating is drawn downward and labelled by magnitude.
 */
import { useMemo } from 'react';

import { MONTH_START_DAY } from '@peasestudio/weather';

import { CHARTS as C } from '../config/copy';
import type { Profile } from '../engine/run';
import { format, LABELS, toDisplay, withUnit } from '../model/units';
import type { UnitSystem } from '../model/units';
import { bandPath, ChartCard, linePath, useTooltip } from './ChartCard';
import type { LegendItem } from './ChartCard';
import { dailyPeaks, dayLabel, HEAT_BINS, heatCells, MONTH_LABELS, niceTicks } from './data';
import { COMPACT_BELOW } from './useWidth';

const LEGEND: readonly LegendItem[] = [
  { label: C.heating, role: 'heat', key: 'rect' },
  { label: C.cooling, role: 'cool', key: 'rect' },
  { label: C.simultaneous, role: 'sim', key: 'rect' },
];

const AXIS = 56;
const RIGHT = 8;

export function YearChart({ profile, units, exportSubtitle }: { profile: Profile; units: UnitSystem; exportSubtitle?: string }) {
  const days = useMemo(() => dailyPeaks(profile), [profile]);
  const cells = useMemo(() => heatCells(profile), [profile]);
  const { tip, show, hide } = useTooltip();
  const max = Math.max(...days.heating, ...days.cooling);
  const toShown = (w: number) => toDisplay('load', Math.max(0, w), units);
  const ticks = niceTicks(toShown(max), 3);
  const months = MONTH_START_DAY.map((first, m) => {
    const last = m < 11 ? MONTH_START_DAY[m + 1]! : 365;
    let h = 0;
    let c = 0;
    for (let d = first; d < last; d++) ((h = Math.max(h, days.heating[d]!)), (c = Math.max(c, days.cooling[d]!)));
    return [MONTH_LABELS[m]!, format('load', h, units), format('load', c, units)];
  });

  return (
    <ChartCard
      id="year"
      title={C.year}
      subtitle={C.yearSubtitle}
      legend={LEGEND}
      exportSubtitle={exportSubtitle}
      note={C.heatMapNote}
      table={{ caption: C.yearTable, head: [C.month, `${C.heating} (${LABELS[units].load})`, `${C.cooling} (${LABELS[units].load})`], rows: months }}
    >
      {(width) => {
        const compact = width < COMPACT_BELOW;
        const plotW = width - AXIS - RIGHT;
        const half = compact ? 90 : 110;
        const top = 28;
        const mid = top + half;
        const bottom = mid + half;
        const cellH = compact ? 4 : 5;
        const mapTop = bottom + 26;
        const height = mapTop + 24 * cellH + 4;
        const top_ = ticks[ticks.length - 1]!;
        const y = (w: number, sign: 1 | -1) => mid - sign * (toShown(w) / top_) * half;
        const xs = days.heating.map((_, d) => AXIS + ((d + 0.5) / 365) * plotW);
        const zero = xs.map(() => mid);
        const cellW = plotW / 365;
        // One path per (class, bin): 8,760 cells in fifteen paths.
        const paths = new Map<string, string[]>();
        cells.cells.forEach((cell, i) => {
          if (cell.kind === 'none') return;
          const key = `${cell.kind}-${cell.bin}`;
          const d = Math.floor(i / 24);
          const h = i % 24;
          const list = paths.get(key) ?? [];
          list.push(`M${(AXIS + d * cellW).toFixed(2)},${mapTop + h * cellH}h${(cellW + 0.05).toFixed(2)}v${cellH}h${-(cellW + 0.05).toFixed(2)}Z`);
          paths.set(key, list);
        });
        const onMove = (e: React.PointerEvent<SVGRectElement>) => {
          const box = e.currentTarget.getBoundingClientRect();
          const scale = width / (e.currentTarget.ownerSVGElement?.getBoundingClientRect().width || width);
          const px = (e.clientX - box.left) * scale;
          const py = (e.clientY - box.top) * scale;
          const d = Math.max(0, Math.min(364, Math.floor((px / plotW) * 365)));
          const flip = px > plotW / 2;
          const at = { x: AXIS + px, y: py + top, flip };
          if (py + top >= mapTop) {
            const h = Math.max(0, Math.min(23, Math.floor((py + top - mapTop) / cellH)));
            const i = d * 24 + h;
            show({
              ...at,
              title: `${dayLabel(d)} · ${C.hourOf(h)}`,
              lines: [
                { value: withUnit('load', profile.heating[i]!, units), label: C.heating, role: 'heat' },
                { value: withUnit('load', profile.coolingTotal[i]!, units), label: C.cooling, role: 'cool' },
                { value: withUnit('load', profile.simultaneous[i]!, units), label: C.simultaneous, role: 'sim' },
              ],
            });
          } else {
            show({
              ...at,
              title: dayLabel(d),
              lines: [
                { value: withUnit('load', days.cooling[d]!, units), label: C.cooling, role: 'cool' },
                { value: withUnit('load', days.heating[d]!, units), label: C.heating, role: 'heat' },
                { value: withUnit('load', days.simultaneous[d]!, units), label: C.simultaneous, role: 'sim' },
              ],
            });
          }
        };
        return (
          <div className="chart-frame">
            <svg className="chart-svg" width={width} height={height} viewBox={`0 0 ${width} ${height}`} role="img" aria-label={C.year}>
              {ticks.map((t) => (
                <g key={t}>
                  <line className="grid" x1={AXIS} x2={width - RIGHT} y1={mid - (t / top_) * half} y2={mid - (t / top_) * half} />
                  {t > 0 && <line className="grid" x1={AXIS} x2={width - RIGHT} y1={mid + (t / top_) * half} y2={mid + (t / top_) * half} />}
                  <text className="tick" x={AXIS - 6} y={mid - (t / top_) * half + 4} textAnchor="end">
                    {t.toLocaleString('en-US')}
                  </text>
                  {t > 0 && (
                    <text className="tick" x={AXIS - 6} y={mid + (t / top_) * half + 4} textAnchor="end">
                      {t.toLocaleString('en-US')}
                    </text>
                  )}
                </g>
              ))}
              <text className="tick" x={AXIS - 6} y={10} textAnchor="end">
                {LABELS[units].load}
              </text>
              <path
                className="fill-cool wash"
                d={bandPath(
                  xs,
                  xs.map((_, d) => y(days.cooling[d]!, 1)),
                  zero,
                )}
              />
              <path
                className="stroke-cool line"
                d={linePath(
                  xs,
                  xs.map((_, d) => y(days.cooling[d]!, 1)),
                )}
              />
              <path
                className="fill-heat wash"
                d={bandPath(
                  xs,
                  zero,
                  xs.map((_, d) => y(days.heating[d]!, -1)),
                )}
              />
              <path
                className="stroke-heat line"
                d={linePath(
                  xs,
                  xs.map((_, d) => y(days.heating[d]!, -1)),
                )}
              />
              <path
                className="fill-sim"
                d={bandPath(
                  xs,
                  xs.map((_, d) => y(days.simultaneous[d]!, 1)),
                  zero,
                )}
              />
              <line className="axis" x1={AXIS} x2={width - RIGHT} y1={mid} y2={mid} />
              {MONTH_START_DAY.map((first, m) => (
                <g key={m}>
                  <line className="grid" x1={AXIS + (first / 365) * plotW} x2={AXIS + (first / 365) * plotW} y1={bottom} y2={bottom + 6} />
                  {(!compact || m % 3 === 0) && (
                    <text className="tick" x={AXIS + (first / 365) * plotW + 3} y={bottom + 18}>
                      {MONTH_LABELS[m]}
                    </text>
                  )}
                </g>
              ))}
              <text className="tick" x={AXIS - 6} y={mapTop + 4} textAnchor="end">
                00
              </text>
              <text className="tick" x={AXIS - 6} y={mapTop + 12 * cellH + 4} textAnchor="end">
                12
              </text>
              <text className="tick" x={AXIS - 6} y={mapTop + 24 * cellH} textAnchor="end">
                24
              </text>
              {[...paths.entries()].map(([key, list]) => {
                const [kind, bin] = key.split('-') as [string, string];
                return <path key={key} className={`fill-${kind}`} fillOpacity={(Number(bin) + 1) / HEAT_BINS} d={list.join('')} />;
              })}
              <rect className="hit" x={AXIS} y={top} width={plotW} height={height - top} onPointerMove={onMove} onPointerLeave={hide} />
            </svg>
            {tip}
          </div>
        );
      }}
    </ChartCard>
  );
}
