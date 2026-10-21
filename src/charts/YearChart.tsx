/**
 * The year (PLAN §7, the mockup's lead chart): each day's peak heating below
 * the line and cooling above, simultaneous load over cooling, hot water's
 * own peak dashed below the line with heating (owner, R10), and under it
 * every hour of the year as a heat map. One axis, one unit; heating is drawn
 * downward and labelled by magnitude.
 *
 * Drag across it to zoom to those days — at a month or less it draws every
 * hour, not each day's peak — and click a day to open it below. The same by
 * keyboard: arrows choose a day, Enter opens it, Escape resets the zoom.
 * The export draws whatever window is showing.
 */
import { useId, useMemo, useRef, useState } from 'react';

import { MONTH_START_DAY, weekdayOfHour } from '@peasestudio/weather';

import { CHARTS as C } from '../config/copy';
import type { Profile } from '../engine/run';
import { format, LABELS, toDisplay, withUnit } from '../model/units';
import type { UnitSystem } from '../model/units';
import { bandPath, ChartCard, linePath, stepped, useTooltip } from './ChartCard';
import type { LegendItem } from './ChartCard';
import { dailyPeaks, dayDetail, dayLabel, FULL_YEAR, HEAT_BINS, heatCells, HOURLY_BELOW_DAYS, MONTH_LABELS, niceTicks, zoomWindow } from './data';
import type { DayWindow } from './data';
import { COMPACT_BELOW } from './useWidth';

const LEGEND: readonly LegendItem[] = [
  { label: C.heating, role: 'heat', key: 'rect' },
  { label: C.cooling, role: 'cool', key: 'rect' },
  { label: C.simultaneous, role: 'sim', key: 'rect' },
  { label: C.dhwDashed, role: 'dhw', key: 'dash' },
];

const AXIS = 56;
const RIGHT = 8;
/** Below this many pixels of travel a press is a click, not a drag. */
const DRAG_PX = 6;

export function YearChart({
  profile,
  units,
  firstWeekday,
  dryBulbC,
  exportSubtitle,
}: {
  profile: Profile;
  units: UnitSystem;
  firstWeekday: number;
  dryBulbC: readonly number[];
  exportSubtitle?: string;
}) {
  const days = useMemo(() => dailyPeaks(profile), [profile]);
  const cells = useMemo(() => heatCells(profile), [profile]);
  const { tip, show, hide } = useTooltip();
  const [view, setView] = useState<DayWindow>(FULL_YEAR);
  const [drag, setDrag] = useState<{ a: number; b: number; px: number } | null>(null);
  const [day, setDay] = useState<number | null>(null);
  const [focus, setFocus] = useState<number | null>(null);
  const clip = useId().replace(/:/g, '');
  const hit = useRef<SVGRectElement>(null);

  const span = view.to - view.from;
  const hourly = span <= HOURLY_BELOW_DAYS;
  // The window's own series: every hour when zoomed in, each day's peak otherwise.
  const series = useMemo(() => {
    if (hourly) {
      const from = view.from * 24;
      const to = view.to * 24;
      const take = (s: ArrayLike<number>) => Array.from({ length: to - from }, (_, k) => s[from + k]!);
      return { heating: take(profile.heating), cooling: take(profile.coolingTotal), simultaneous: take(profile.simultaneous), dhw: take(profile.dhw) };
    }
    return {
      heating: days.heating.slice(view.from, view.to),
      cooling: days.cooling.slice(view.from, view.to),
      simultaneous: days.simultaneous.slice(view.from, view.to),
      dhw: days.dhw.slice(view.from, view.to),
    };
  }, [hourly, view, profile, days]);
  const toShown = (w: number) => toDisplay('load', Math.max(0, w), units);
  const ticks = niceTicks(toShown(Math.max(...series.heating, ...series.cooling, ...series.dhw)), 3);
  const months = MONTH_START_DAY.map((first, m) => {
    const last = m < 11 ? MONTH_START_DAY[m + 1]! : 365;
    let h = 0;
    let c = 0;
    let w = 0;
    for (let d = first; d < last; d++) ((h = Math.max(h, days.heating[d]!)), (c = Math.max(c, days.cooling[d]!)), (w = Math.max(w, days.dhw[d]!)));
    return [MONTH_LABELS[m]!, format('load', h, units), format('load', c, units), format('load', w, units)];
  });
  const zoomed = view.from !== 0 || view.to !== 365;
  const subtitle = zoomed ? `${C.showing(dayLabel(view.from), dayLabel(view.to - 1))}${hourly ? ` · ${C.hourlyNote}` : ''}` : C.yearSubtitle;

  return (
    <ChartCard
      id="year"
      title={C.year}
      subtitle={subtitle}
      legend={LEGEND}
      exportSubtitle={zoomed ? [exportSubtitle, C.showing(dayLabel(view.from), dayLabel(view.to - 1))].filter(Boolean).join(' · ') : exportSubtitle}
      controls={
        zoomed ? (
          <button type="button" className="btn btn-small" onClick={() => setView(FULL_YEAR)}>
            {C.resetZoom}
          </button>
        ) : undefined
      }
      note={`${C.heatMapNote} ${C.yearHint}`}
      table={{ caption: C.yearTable, head: [C.month, `${C.heating} (${LABELS[units].load})`, `${C.cooling} (${LABELS[units].load})`, `${C.dhw} (${LABELS[units].load})`], rows: months }}
      below={
        day !== null ? (
          <DayPanel
            profile={profile}
            day={day}
            weekday={C.weekdays[weekdayOfHour(day * 24, firstWeekday)]!}
            dryBulbC={dryBulbC}
            units={units}
            onClose={() => setDay(null)}
            onZoom={() => setView(zoomWindow(day - 3, day + 4))}
          />
        ) : undefined
      }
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
        const xDay = (d: number) => AXIS + ((d - view.from) / span) * plotW;
        const dayAt = (px: number) => view.from + (px / plotW) * span;
        // Daily: one point per day at its middle. Hourly: each hour flat across its interval.
        let xs: number[];
        let pick: (s: readonly number[]) => number[];
        if (hourly) {
          const st = stepped(series.heating);
          xs = st.at.map((h) => xDay(view.from + h / 24));
          pick = (s) => stepped(s).v;
        } else {
          xs = series.heating.map((_, k) => xDay(view.from + k + 0.5));
          pick = (s) => [...s];
        }
        const zero = xs.map(() => mid);
        const ups = pick(series.cooling).map((v) => y(v, 1));
        const downs = pick(series.heating).map((v) => y(v, -1));
        const sims = pick(series.simultaneous).map((v) => y(v, 1));
        const dhws = pick(series.dhw).map((v) => y(v, -1));
        const cellW = plotW / span;
        const paths = new Map<string, string[]>();
        for (let d = view.from; d < view.to; d++) {
          for (let h = 0; h < 24; h++) {
            const cell = cells.cells[d * 24 + h]!;
            if (cell.kind === 'none') continue;
            const key = `${cell.kind}-${cell.bin}`;
            const list = paths.get(key) ?? [];
            list.push(`M${xDay(d).toFixed(2)},${mapTop + h * cellH}h${(cellW + 0.05).toFixed(2)}v${cellH}h${-(cellW + 0.05).toFixed(2)}Z`);
            paths.set(key, list);
          }
        }
        // Axis labels: months across the year, days once zoomed past two months.
        const labels: { x: number; text: string }[] = [];
        if (span > 62) {
          MONTH_START_DAY.forEach((first, m) => {
            const last = m < 11 ? MONTH_START_DAY[m + 1]! : 365;
            if (last <= view.from || first >= view.to) return;
            if (compact && span > 200 && m % 3 !== 0) return;
            labels.push({ x: xDay(Math.max(first, view.from)) + 3, text: MONTH_LABELS[m]! });
          });
        } else {
          const step = Math.max(1, Math.ceil(span / (compact ? 4 : 8)));
          for (let d = view.from; d < view.to; d += step) labels.push({ x: xDay(d) + 3, text: dayLabel(d) });
        }

        const tipAt = (d: number, h: number | null, px: number, py: number) => {
          const at = { x: AXIS + px, y: py, flip: px > plotW / 2 };
          if (h !== null) {
            const i = d * 24 + h;
            show({
              ...at,
              title: `${dayLabel(d)} · ${C.hourOf(h)}`,
              lines: [
                { value: withUnit('load', profile.coolingTotal[i]!, units), label: C.cooling, role: 'cool' },
                { value: withUnit('load', profile.heating[i]!, units), label: C.heating, role: 'heat' },
                { value: withUnit('load', profile.simultaneous[i]!, units), label: C.simultaneous, role: 'sim' },
                { value: withUnit('load', profile.dhw[i]!, units), label: C.dhw, role: 'dhw', dash: true },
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
                { value: withUnit('load', days.dhw[d]!, units), label: C.dhw, role: 'dhw', dash: true },
              ],
            });
          }
        };
        const local = (e: React.PointerEvent<SVGRectElement>) => {
          const box = e.currentTarget.getBoundingClientRect();
          const scale = width / (e.currentTarget.ownerSVGElement?.getBoundingClientRect().width || width);
          return { px: Math.max(0, Math.min(plotW, (e.clientX - box.left) * scale)), py: (e.clientY - box.top) * scale + top };
        };
        const onDown = (e: React.PointerEvent<SVGRectElement>) => {
          if (e.button !== 0) return;
          e.currentTarget.setPointerCapture?.(e.pointerId);
          const { px } = local(e);
          setDrag({ a: dayAt(px), b: dayAt(px), px });
        };
        const onMove = (e: React.PointerEvent<SVGRectElement>) => {
          const { px, py } = local(e);
          const d = Math.max(view.from, Math.min(view.to - 1, Math.floor(dayAt(px))));
          if (drag) setDrag({ ...drag, b: dayAt(px) });
          const h =
            hourly && py < mapTop ? Math.floor((dayAt(px) - d) * 24) : py >= mapTop ? Math.max(0, Math.min(23, Math.floor((py - mapTop) / cellH))) : null;
          tipAt(d, h, px, py);
        };
        const onUp = (e: React.PointerEvent<SVGRectElement>) => {
          if (!drag) return;
          const { px } = local(e);
          if (Math.abs(px - drag.px) >= DRAG_PX) setView(zoomWindow(drag.a, dayAt(px)));
          else setDay(Math.max(view.from, Math.min(view.to - 1, Math.floor(dayAt(px)))));
          setDrag(null);
        };
        const onKey = (e: React.KeyboardEvent<SVGRectElement>) => {
          const current = focus ?? day ?? view.from;
          const move = (d: number) => {
            const next = Math.max(0, Math.min(364, d));
            setFocus(next);
            if (next < view.from || next >= view.to) setView(zoomWindow(next - span / 2, next + span / 2));
            tipAt(next, null, ((next + 0.5 - view.from) / span) * plotW, mid);
          };
          if (e.key === 'ArrowRight') move(current + 1);
          else if (e.key === 'ArrowLeft') move(current - 1);
          else if (e.key === 'Enter' || e.key === ' ') setDay(current);
          else if (e.key === 'Escape') (setView(FULL_YEAR), setDay(null), hide());
          else return;
          e.preventDefault();
        };
        const mark = focus ?? day;
        return (
          <div className="chart-frame">
            <svg className="chart-svg" width={width} height={height} viewBox={`0 0 ${width} ${height}`} role="img" aria-label={C.year}>
              <defs>
                <clipPath id={clip}>
                  <rect x={AXIS} y={0} width={plotW} height={height} />
                </clipPath>
              </defs>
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
              <g clipPath={`url(#${clip})`}>
                <path className="fill-cool wash" d={bandPath(xs, ups, zero)} />
                <path className="stroke-cool line" d={linePath(xs, ups)} />
                <path className="fill-heat wash" d={bandPath(xs, zero, downs)} />
                <path className="stroke-heat line" d={linePath(xs, downs)} />
                <path className="fill-sim" d={bandPath(xs, sims, zero)} />
                <path className="stroke-dhw line dash" d={linePath(xs, dhws)} />
                {[...paths.entries()].map(([key, list]) => {
                  const [kind, bin] = key.split('-') as [string, string];
                  return <path key={key} className={`fill-${kind}`} fillOpacity={(Number(bin) + 1) / HEAT_BINS} d={list.join('')} />;
                })}
              </g>
              <line className="axis" x1={AXIS} x2={width - RIGHT} y1={mid} y2={mid} />
              {labels.map((l) => (
                <g key={`${l.x}-${l.text}`}>
                  <line className="grid" x1={l.x - 3} x2={l.x - 3} y1={bottom} y2={bottom + 6} />
                  <text className="tick" x={l.x} y={bottom + 18}>
                    {l.text}
                  </text>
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
              {mark !== null && mark >= view.from && mark < view.to && (
                <rect className="day-mark crosshair" x={xDay(mark)} y={top} width={Math.max(1, cellW)} height={height - top - 4} />
              )}
              {drag && Math.abs(xDay(drag.b) - xDay(drag.a)) > 1 && (
                <rect
                  className="zoom-band crosshair"
                  x={Math.min(xDay(drag.a), xDay(drag.b))}
                  y={top}
                  width={Math.abs(xDay(drag.b) - xDay(drag.a))}
                  height={height - top - 4}
                />
              )}
              <rect
                ref={hit}
                className="hit"
                x={AXIS}
                y={top}
                width={plotW}
                height={height - top}
                tabIndex={0}
                role="slider"
                aria-label={C.yearKeys}
                aria-valuemin={1}
                aria-valuemax={365}
                aria-valuenow={(mark ?? view.from) + 1}
                aria-valuetext={dayLabel(mark ?? view.from)}
                onPointerDown={onDown}
                onPointerMove={onMove}
                onPointerUp={onUp}
                onPointerLeave={() => {
                  if (!drag) hide();
                }}
                onKeyDown={onKey}
                onBlur={() => (setFocus(null), hide())}
              />
            </svg>
            {tip}
          </div>
        );
      }}
    </ChartCard>
  );
}

/** One day, opened from the year: every hour, the outdoor range, the day's peaks and energy. */
function DayPanel(props: {
  profile: Profile;
  day: number;
  weekday: string;
  dryBulbC: readonly number[];
  units: UnitSystem;
  onClose: () => void;
  onZoom: () => void;
}) {
  const { units } = props;
  const d = useMemo(() => dayDetail(props.profile, props.day), [props.profile, props.day]);
  const temps = props.dryBulbC.slice(props.day * 24, props.day * 24 + 24);
  const label = dayLabel(props.day);
  const peakOf = (s: readonly number[]) => s.reduce((best, v, h) => (v > s[best]! ? h : best), 0);
  const ticks = niceTicks(toDisplay('load', Math.max(...d.heating, ...d.cooling, ...d.dhw), units), 3);
  const top = ticks[ticks.length - 1]!;
  const W = 480;
  const H = 150;
  const L = 52;
  const x = (h: number) => L + (h / 24) * (W - L - 6);
  const y = (w: number) => 10 + H - (toDisplay('load', Math.max(0, w), units) / top) * H;
  const line = (s: readonly number[]) => {
    const st = stepped(s);
    return linePath(st.at.map(x), st.v.map(y));
  };
  const stat = (name: string, s: readonly number[], energy: number) =>
    s.some((v) => v > 1)
      ? `${name}: ${C.dayPeak(withUnit('load', s[peakOf(s)]!, units), C.hourOf(peakOf(s)))} · ${C.dayEnergy(withUnit('energy', energy, units))}`
      : null;
  return (
    <section className="day-panel" aria-labelledby={`day-${props.day}`}>
      <div className="chart-head">
        <h4 id={`day-${props.day}`} className="day-title">
          {C.dayTitle(label, props.weekday)}
        </h4>
        <div className="chart-controls">
          <button type="button" className="btn btn-small" onClick={props.onZoom}>
            {C.zoomDay}
          </button>
          <button type="button" className="btn btn-small" onClick={props.onClose}>
            {C.closeDay}
          </button>
        </div>
      </div>
      <p className="chart-subtitle">
        {[
          C.dayOutdoor(withUnit('temperature', Math.min(...temps), units, 0), withUnit('temperature', Math.max(...temps), units, 0)),
          stat(C.heating, d.heating, d.energy.heating),
          stat(C.cooling, d.cooling, d.energy.cooling),
          stat(C.dhw, d.dhw, d.energy.dhw),
        ]
          .filter(Boolean)
          .join(' · ')}
      </p>
      <svg className="day-svg" width={W} height={H + 30} viewBox={`0 0 ${W} ${H + 30}`} role="img" aria-label={C.dayTable(label)}>
        {ticks.map((t) => (
          <g key={t}>
            <line className="grid" x1={L} x2={W - 6} y1={10 + H - (t / top) * H} y2={10 + H - (t / top) * H} />
            <text className="tick" x={L - 6} y={14 + H - (t / top) * H} textAnchor="end">
              {t.toLocaleString('en-US')}
            </text>
          </g>
        ))}
        <path className="stroke-heat line" d={line(d.heating)} />
        <path className="stroke-cool line" d={line(d.cooling)} />
        <path className="stroke-sim line" d={line(d.simultaneous)} />
        <path className="stroke-dhw line dash" d={line(d.dhw)} />
        <line className="axis" x1={L} x2={W - 6} y1={10 + H} y2={10 + H} />
        {[0, 6, 12, 18, 24].map((h) => (
          <text key={h} className="tick" x={x(h)} y={H + 26} textAnchor={h === 0 ? 'start' : h === 24 ? 'end' : 'middle'}>
            {String(h).padStart(2, '0')}
          </text>
        ))}
      </svg>
      <div className="visually-hidden">
        <table>
          <caption>{C.dayTable(label)}</caption>
          <thead>
            <tr>
              <th scope="col">{C.hour}</th>
              <th scope="col">{C.outdoor}</th>
              <th scope="col">{C.heating}</th>
              <th scope="col">{C.cooling}</th>
              <th scope="col">{C.simultaneous}</th>
              <th scope="col">{C.dhw}</th>
            </tr>
          </thead>
          <tbody>
            {d.heating.map((_, h) => (
              <tr key={h}>
                <th scope="row">{C.hourOf(h)}</th>
                <td>{withUnit('temperature', temps[h]!, units, 1)}</td>
                <td>{withUnit('load', d.heating[h]!, units)}</td>
                <td>{withUnit('load', d.cooling[h]!, units)}</td>
                <td>{withUnit('load', d.simultaneous[h]!, units)}</td>
                <td>{withUnit('load', d.dhw[h]!, units)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
