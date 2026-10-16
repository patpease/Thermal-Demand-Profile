/**
 * Monthly thermal energy: space heating, total cooling and hot water, three
 * columns per month on one axis. Hot water is its own series (rule 6).
 */
import { useMemo } from 'react';

import { CHARTS as C } from '../config/copy';
import type { Profile } from '../engine/run';
import { LABELS, toDisplay, withUnit } from '../model/units';
import type { UnitSystem } from '../model/units';
import { ChartCard, columnPath, useTooltip } from './ChartCard';
import type { LegendItem } from './ChartCard';
import { MONTH_LABELS, MONTH_NAMES, monthlyTotals, niceTicks } from './data';
import { COMPACT_BELOW } from './useWidth';

const LEGEND: readonly LegendItem[] = [
  { label: C.heating, role: 'heat', key: 'rect' },
  { label: C.cooling, role: 'cool', key: 'rect' },
  { label: C.dhw, role: 'dhw', key: 'rect' },
];
const AXIS = 52;
const SERIES = [
  { key: 'heating', role: 'heat', label: C.heating },
  { key: 'cooling', role: 'cool', label: C.cooling },
  { key: 'dhw', role: 'dhw', label: C.dhw },
] as const;

export function MonthlyChart({ profile, units, exportSubtitle }: { profile: Profile; units: UnitSystem; exportSubtitle?: string }) {
  const totals = useMemo(() => monthlyTotals(profile), [profile]);
  const { tip, show, hide } = useTooltip();
  const peak = Math.max(...totals.heating, ...totals.cooling, ...totals.dhw);
  const ticks = niceTicks(toDisplay('energy', peak, units), 4);
  const top = ticks[ticks.length - 1]!;
  const rows = MONTH_NAMES.map((m, i) => [
    m,
    withUnit('energy', totals.heating[i]!, units),
    withUnit('energy', totals.cooling[i]!, units),
    withUnit('energy', totals.dhw[i]!, units),
  ]);
  return (
    <ChartCard
      id="monthly"
      title={C.monthly}
      subtitle={C.monthlySubtitle}
      exportSubtitle={exportSubtitle}
      legend={LEGEND}
      table={{ caption: C.monthlyTable, head: [C.month, C.heating, C.cooling, C.dhw], rows }}
    >
      {(width) => {
        const compact = width < COMPACT_BELOW;
        const plotW = width - AXIS - 4;
        const ph = compact ? 160 : 200;
        const y0 = 30;
        const height = y0 + ph + 26;
        const slot = plotW / 12;
        const bar = Math.min(16, (slot - 8) / 3 - 2);
        const y = (wh: number) => (toDisplay('energy', wh, units) / top) * ph;
        return (
          <div className="chart-frame">
            <svg className="chart-svg" width={width} height={height} viewBox={`0 0 ${width} ${height}`} role="img" aria-label={C.monthly}>
              {ticks.map((t) => (
                <g key={t}>
                  <line className="grid" x1={AXIS} x2={width - 4} y1={y0 + ph - (t / top) * ph} y2={y0 + ph - (t / top) * ph} />
                  <text className="tick" x={AXIS - 6} y={y0 + ph - (t / top) * ph + 4} textAnchor="end">
                    {t.toLocaleString('en-US')}
                  </text>
                </g>
              ))}
              <text className="tick" x={AXIS - 6} y={12} textAnchor="end">
                {LABELS[units].energy}
              </text>
              {MONTH_LABELS.map((label, m) => {
                const group = 3 * bar + 2 * 2;
                const gx = AXIS + m * slot + (slot - group) / 2;
                return (
                  <g key={label}>
                    {SERIES.map((s, k) => (
                      <path key={s.key} className={`fill-${s.role}`} d={columnPath(gx + k * (bar + 2), y0 + ph, bar, y(totals[s.key][m]!))} />
                    ))}
                    <text className="tick" x={AXIS + m * slot + slot / 2} y={y0 + ph + 16} textAnchor="middle">
                      {compact ? label.charAt(0) : label}
                    </text>
                    <rect
                      className="hit"
                      x={AXIS + m * slot}
                      y={y0}
                      width={slot}
                      height={ph}
                      onPointerMove={(e) => {
                        const svg = e.currentTarget.ownerSVGElement!.getBoundingClientRect();
                        show({
                          x: e.clientX - svg.left,
                          y: e.clientY - svg.top,
                          flip: e.clientX - svg.left > width / 2,
                          title: MONTH_NAMES[m]!,
                          lines: SERIES.map((s) => ({ value: withUnit('energy', totals[s.key][m]!, units), label: s.label, role: s.role })),
                        });
                      }}
                      onPointerLeave={hide}
                    />
                  </g>
                );
              })}
              <line className="axis" x1={AXIS} x2={width - 4} y1={y0 + ph} y2={y0 + ph} />
            </svg>
            {tip}
          </div>
        );
      }}
    </ChartCard>
  );
}
