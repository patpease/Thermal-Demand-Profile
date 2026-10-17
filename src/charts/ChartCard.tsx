/**
 * What every chart shares: the card with its title, legend, export buttons
 * and hidden table; the tooltip; column paths.
 *
 * Every figure is also a visually hidden table (tooltips enhance, never
 * gate). Colours are classes over `--chart-*` tokens, never style
 * attributes; the tooltip's position goes through React's style prop, the
 * CSSOM, which CSP does not govern.
 */
import { useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';

import { CHARTS } from '../config/copy';
import type { Role } from './data';
import { EXPORT_PLOT, exportChart } from './exportChart';
import type { LegendSwatch } from './exportChart';
import { DESK_WIDTH, useWidth } from './useWidth';

/** A mark's colour class suffix: a series, a Detailed layer step, or ink. */
export type Paint = Role | 'ink' | `${'heat' | 'cool'}-${1 | 2 | 3 | 4 | 5 | 6}`;

export interface LegendItem {
  readonly label: string;
  readonly role: Paint;
  readonly key: LegendSwatch['key'];
}

export interface Table {
  readonly caption: string;
  readonly head: readonly string[];
  readonly rows: readonly (readonly string[])[];
}

export function Legend({ items }: { items: readonly LegendItem[] }) {
  if (items.length < 2) return null;
  return (
    <ul className="chart-legend" aria-hidden="true">
      {items.map((l) => (
        <li key={l.label}>
          <svg width="16" height="10" viewBox="0 0 16 10">
            {l.key === 'rect' ? (
              <rect x="0" y="0" width="16" height="10" rx="2" className={`fill-${l.role}`} />
            ) : (
              <line
                x1="1"
                y1="5"
                x2="15"
                y2="5"
                className={`stroke-${l.role}`}
                strokeWidth="2"
                strokeLinecap="round"
                strokeDasharray={l.key === 'dash' ? '4 3' : undefined}
              />
            )}
          </svg>
          {l.label}
        </li>
      ))}
    </ul>
  );
}

export function ChartCard(props: {
  id: string;
  title: string;
  subtitle?: string | undefined;
  /** Above the plot, beside the title: the chart's own view toggles. */
  controls?: ReactNode;
  legend?: readonly LegendItem[];
  table: Table;
  note?: ReactNode;
  /** Under the plot, on screen only: a control the chart reads (HRC capacity). */
  below?: ReactNode;
  /** The export's subtitle: the building and its weather. */
  exportSubtitle?: string | undefined;
  children: (width: number) => ReactNode;
}) {
  const box = useRef<HTMLDivElement>(null);
  const width = useWidth(box);
  const stage = useRef<HTMLDivElement>(null);
  const [exporting, setExporting] = useState<'png' | 'svg' | null>(null);
  const [error, setError] = useState<string | null>(null);
  const legend = props.legend ?? [];

  useEffect(() => {
    if (!exporting || !stage.current) return;
    let live = true;
    exportChart({
      stage: stage.current,
      title: props.title,
      subtitle: props.exportSubtitle,
      legend: legend.map((l) => ({ label: l.label, key: l.key, className: l.key === 'rect' ? `fill-${l.role}` : `stroke-${l.role}` })),
      filename: `thermal-demand-${props.id}.${exporting}`,
      format: exporting,
    })
      .catch((e: unknown) => live && setError(e instanceof Error ? e.message : String(e)))
      .finally(() => live && setExporting(null));
    return () => {
      live = false;
    };
  }, [exporting, props.id, props.title, props.exportSubtitle, legend]);

  return (
    <figure className="chart-card" aria-labelledby={`${props.id}-title`}>
      <div className="chart-head">
        <h3 id={`${props.id}-title`} className="chart-title display">
          {props.title}
        </h3>
        {props.controls && <div className="chart-controls">{props.controls}</div>}
      </div>
      {props.subtitle && <p className="chart-subtitle">{props.subtitle}</p>}
      <Legend items={legend} />
      <div ref={box} className="chart-plot">
        {props.children(width || DESK_WIDTH)}
      </div>
      {props.below}
      {props.note && <figcaption className="chart-note">{props.note}</figcaption>}
      <div className="chart-actions">
        {(['png', 'svg'] as const).map((f) => (
          <button
            key={f}
            type="button"
            className="btn btn-small"
            disabled={exporting !== null}
            onClick={() => {
              setError(null);
              setExporting(f);
            }}
          >
            {exporting === f ? CHARTS.saving : f === 'png' ? CHARTS.savePng : CHARTS.saveSvg}
          </button>
        ))}
        {error && <span className="note">{error}</span>}
      </div>
      {exporting && (
        <div className="chart-export-stage" data-theme="light" aria-hidden="true" ref={stage}>
          {props.children(EXPORT_PLOT)}
        </div>
      )}
      <div className="visually-hidden">
        <table>
          <caption>{props.table.caption}</caption>
          <thead>
            <tr>
              {props.table.head.map((h) => (
                <th key={h} scope="col">
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {props.table.rows.map((r, i) => (
              <tr key={i}>
                {r.map((c, j) =>
                  j === 0 ? (
                    <th key={j} scope="row">
                      {c}
                    </th>
                  ) : (
                    <td key={j}>{c}</td>
                  ),
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </figure>
  );
}

export interface TipLine {
  readonly value: string;
  readonly label: string;
  readonly role?: Paint;
  readonly dash?: boolean;
}

/** One tooltip per chart, near the pointer, flipped left past the middle. */
export function useTooltip() {
  const [tip, setTip] = useState<{ x: number; y: number; flip: boolean; title: string; lines: readonly TipLine[] } | null>(null);
  const node = tip ? (
    <div className="chart-tip" role="status" style={{ left: tip.x, top: tip.y, transform: `translate(${tip.flip ? 'calc(-100% - 12px)' : '12px'}, -50%)` }}>
      <p className="chart-tip-title">{tip.title}</p>
      {tip.lines.map((l) => (
        <p key={l.label} className="chart-tip-line">
          {l.role && (
            <svg width="12" height="4" viewBox="0 0 12 4" aria-hidden="true">
              <line
                x1="1"
                y1="2"
                x2="11"
                y2="2"
                className={`stroke-${l.role}`}
                strokeWidth="2"
                strokeLinecap="round"
                strokeDasharray={l.dash ? '3 2' : undefined}
              />
            </svg>
          )}
          <strong>{l.value}</strong> <span className="chart-tip-label">{l.label}</span>
        </p>
      ))}
    </div>
  ) : null;
  return { tip: node, show: setTip, hide: () => setTip(null), at: tip?.x ?? null };
}

/** A column with a rounded data end and a square baseline; a negative height grows down. */
export function columnPath(x: number, base: number, width: number, height: number, r = 4): string {
  if (Math.abs(height) < 0.5) return '';
  const k = Math.min(r, Math.abs(height), width / 2);
  if (height > 0) {
    const top = base - height;
    return `M${x},${base}V${top + k}Q${x},${top} ${x + k},${top}H${x + width - k}Q${x + width},${top} ${x + width},${top + k}V${base}Z`;
  }
  const bottom = base - height;
  return `M${x},${base}V${bottom - k}Q${x},${bottom} ${x + k},${bottom}H${x + width - k}Q${x + width},${bottom} ${x + width},${bottom - k}V${base}Z`;
}

/** An area between two lines (top, bottom) over x positions, as one path. */
export function bandPath(xs: readonly number[], top: readonly number[], bottom: readonly number[]): string {
  if (xs.length === 0) return '';
  const up = xs.map((x, i) => `${i ? 'L' : 'M'}${x.toFixed(1)},${top[i]!.toFixed(1)}`).join('');
  const down = xs
    .map((_, k) => xs.length - 1 - k)
    .map((i) => `L${xs[i]!.toFixed(1)},${bottom[i]!.toFixed(1)}`)
    .join('');
  return `${up}${down}Z`;
}

export function linePath(xs: readonly number[], ys: readonly number[]): string {
  return xs.map((x, i) => `${i ? 'L' : 'M'}${x.toFixed(1)},${ys[i]!.toFixed(1)}`).join('');
}

/** Step positions for hourly data: each hour drawn flat across its interval [h, h+1). */
export function stepped(values: readonly number[]): { at: number[]; v: number[] } {
  const at: number[] = [];
  const v: number[] = [];
  values.forEach((x, h) => {
    at.push(h, h + 1);
    v.push(x, x);
  });
  return { at, v };
}

/**
 * A Detailed layer's paint: of `n` layers, the k-th takes a step spread
 * across its side's six-step ramp (two layers take steps 1 and 6, not 1
 * and 2), so neighbours are as far apart as the ramp allows.
 */
export const layerPaint = (side: 'heat' | 'cool', k: number, n = 6): Paint => {
  const step = n <= 1 ? 0 : Math.round((Math.min(k, n - 1) * 5) / (Math.min(n, 6) - 1));
  return `${side}-${(Math.min(step, 5) + 1) as 1 | 2 | 3 | 4 | 5 | 6}`;
};
