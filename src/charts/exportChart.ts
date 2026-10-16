/**
 * A chart as a PNG or an SVG file (phase 07, PLAN §7).
 *
 * The chart is drawn a second time off screen, at the desk width, inside a
 * `data-theme="light"` stage: an export is never the phone layout and never
 * the dark theme. Computed styles are read from that copy and written onto
 * its clone as SVG PRESENTATION ATTRIBUTES — an SVG in an <img> sees no
 * stylesheet, and the CSP refuses a style="…" attribute written from script
 * (Thermal Network Studio shipped 116 refusals before it learned this).
 *
 * One footer line — the mark, the app, the host, the month — and nothing else:
 * scope and limitations live on the Learn tab only (rule 9). The mark is the
 * phase 00 placeholder (`BRAND.markIsPlaceholder`).
 *
 * Browser only; verified in Chromium, never in jsdom (no canvas, no decoder).
 */
import monoUrl from '@fontsource/ibm-plex-mono/files/ibm-plex-mono-latin-400-normal.woff2?url';
import serifUrl from '@fontsource/ibm-plex-serif/files/ibm-plex-serif-latin-400-normal.woff2?url';

import { MARK_STANDARD, markInner } from '../brand/mark';
import { BRAND } from '../config/branding';
import { CHARTS } from '../config/copy';

export const EXPORT_WIDTH = 1200;
export const EXPORT_MARGIN = 48;
/** The width the chart is drawn at inside the export. */
export const EXPORT_PLOT = EXPORT_WIDTH - 2 * EXPORT_MARGIN;

const PROPS = [
  'fill',
  'fill-opacity',
  'stroke',
  'stroke-width',
  'stroke-opacity',
  'stroke-dasharray',
  'stroke-linecap',
  'stroke-linejoin',
  'opacity',
  'font-family',
  'font-size',
  'font-weight',
  'letter-spacing',
  'text-anchor',
  'dominant-baseline',
] as const;

export const escapeXml = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

function inlineStyles(live: Element, clone: Element): void {
  const a = [live, ...live.querySelectorAll('*')];
  const b = [clone, ...clone.querySelectorAll('*')];
  a.forEach((el, i) => {
    const target = b[i];
    if (!target) return;
    const cs = getComputedStyle(el);
    for (const p of PROPS) {
      const v = cs.getPropertyValue(p);
      if (v) target.setAttribute(p, v);
    }
    if (cs.getPropertyValue('text-transform') === 'uppercase' && target.childNodes.length === 1 && target.firstChild?.nodeType === 3) {
      target.textContent = (target.textContent ?? '').toUpperCase();
    }
    if (el.classList.contains('hit') || el.classList.contains('crosshair')) target.setAttribute('data-drop', '');
    target.removeAttribute('class');
  });
}

let fonts: Promise<{ mono: string; serif: string }> | null = null;
async function dataUri(url: string): Promise<string> {
  const buffer = new Uint8Array(await (await fetch(url)).arrayBuffer());
  let binary = '';
  for (let i = 0; i < buffer.length; i += 0x8000) binary += String.fromCharCode(...buffer.subarray(i, i + 0x8000));
  return `data:font/woff2;base64,${btoa(binary)}`;
}
const exportFonts = () => (fonts ??= Promise.all([dataUri(monoUrl), dataUri(serifUrl)]).then(([mono, serif]) => ({ mono, serif })));

export const exportFooter = (d: Date) => `${BRAND.appName} · ${BRAND.host} · ${d.toLocaleDateString('en-US', { month: 'long', year: 'numeric' })}`;

export interface LegendSwatch {
  readonly label: string;
  readonly colour: string;
  readonly opacity: number;
  readonly key: 'rect' | 'line' | 'dash';
}

export function composeChartSvg(input: {
  chart: string;
  chartHeight: number;
  title: string;
  subtitle?: string | undefined;
  legend: readonly LegendSwatch[];
  ink: string;
  muted: string;
  rule: string;
  date: Date;
  fonts: { mono?: string; serif?: string };
}): { svg: string; height: number } {
  const L = EXPORT_MARGIN;
  const mono = `'IBM Plex Mono', ui-monospace, monospace`;
  const serif = `'IBM Plex Serif', Georgia, serif`;
  const face = [
    input.fonts.mono ? `@font-face{font-family:'IBM Plex Mono';src:url(${input.fonts.mono}) format('woff2');}` : '',
    input.fonts.serif ? `@font-face{font-family:'IBM Plex Serif';src:url(${input.fonts.serif}) format('woff2');}` : '',
  ].join('');
  const t = (x: number, y: number, size: number, text: string, fill: string, family = mono) =>
    `<text x="${x}" y="${y}" font-family="${escapeXml(family)}" font-size="${size}" fill="${fill}">${escapeXml(text)}</text>`;
  let y = 58;
  const parts = [t(L, y, 26, input.title, input.ink, serif)];
  if (input.subtitle) {
    y += 28;
    parts.push(t(L, y, 15, input.subtitle, input.muted));
  }
  if (input.legend.length > 1) {
    y += 32;
    let x = L;
    for (const l of input.legend) {
      parts.push(
        l.key === 'rect'
          ? `<rect x="${x}" y="${y - 10}" width="16" height="10" rx="2" fill="${l.colour}" fill-opacity="${l.opacity}"/>`
          : `<line x1="${x}" y1="${y - 5}" x2="${x + 16}" y2="${y - 5}" stroke="${l.colour}" stroke-width="2.5" stroke-linecap="round"${l.key === 'dash' ? ' stroke-dasharray="4 3"' : ''}/>`,
      );
      parts.push(t(x + 22, y, 13, l.label, input.muted));
      x += 22 + l.label.length * 8 + 22;
    }
  }
  y += 22;
  const chartTop = y;
  y += input.chartHeight + 32;
  const height = y + 56;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${EXPORT_WIDTH}" height="${height}" viewBox="0 0 ${EXPORT_WIDTH} ${height}">
<style>${face}</style>
<rect width="${EXPORT_WIDTH}" height="${height}" fill="#FBF9F3"/>
${parts.join('\n')}
<g transform="translate(${L} ${chartTop})">${input.chart}</g>
<line x1="${L}" y1="${y}" x2="${EXPORT_WIDTH - L}" y2="${y}" stroke="${input.rule}" stroke-width="1"/>
<g transform="translate(${L} ${y + 14}) scale(${24 / 70})">${markInner(MARK_STANDARD)}</g>
${t(L + 34, y + 31, 13, exportFooter(input.date), input.muted)}
</svg>`;
  return { svg, height };
}

function download(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export interface ChartExport {
  readonly stage: HTMLElement;
  readonly title: string;
  readonly subtitle?: string | undefined;
  readonly legend: readonly { label: string; className: string; key: LegendSwatch['key'] }[];
  readonly filename: string;
  readonly format: 'png' | 'svg';
}

/** The finished SVG for a stage holding one `svg.chart-svg`. */
export async function chartSvg(e: Omit<ChartExport, 'filename' | 'format'>): Promise<{ svg: string; height: number }> {
  const live = e.stage.querySelector('svg.chart-svg');
  if (!(live instanceof SVGSVGElement)) throw new Error(CHARTS.nothingToExport);
  const clone = live.cloneNode(true) as SVGSVGElement;
  inlineStyles(live, clone);
  const w = live.width.baseVal.value;
  const h = live.height.baseVal.value;
  clone.setAttribute('width', String(w));
  clone.setAttribute('height', String(h));
  clone.querySelectorAll('[data-drop]').forEach((n) => n.remove());
  const cs = getComputedStyle(e.stage);
  const token = (name: string) => cs.getPropertyValue(name).trim();
  // A swatch's colour is read from a probe carrying the legend's own class.
  const probe = document.createElementNS('http://www.w3.org/2000/svg', 'rect');
  e.stage.appendChild(probe);
  const legend = e.legend.map((l) => {
    probe.setAttribute('class', l.className);
    const pcs = getComputedStyle(probe);
    const colour = l.key === 'rect' ? pcs.fill : pcs.stroke;
    return { label: l.label, key: l.key, opacity: 1, colour: colour && colour !== 'none' ? colour : token('--ink') };
  });
  probe.remove();
  return composeChartSvg({
    chart: new XMLSerializer().serializeToString(clone),
    chartHeight: h,
    title: e.title,
    subtitle: e.subtitle,
    legend,
    ink: token('--ink') || '#0C2A24',
    muted: token('--muted') || '#5B6E66',
    rule: token('--border-strong') || '#CBD3CB',
    date: new Date(),
    fonts: await exportFonts(),
  });
}

export async function exportChart(e: ChartExport): Promise<void> {
  const { svg, height } = await chartSvg(e);
  if (e.format === 'svg') return download(new Blob([svg], { type: 'image/svg+xml' }), e.filename);
  const url = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' }));
  try {
    const img = new Image();
    await new Promise<void>((resolve, reject) => {
      img.onload = () => resolve();
      img.onerror = () => reject(new Error(CHARTS.exportFailed));
      img.src = url;
    });
    await new Promise((r) => requestAnimationFrame(() => r(null)));
    const scale = 2;
    const canvas = document.createElement('canvas');
    canvas.width = EXPORT_WIDTH * scale;
    canvas.height = height * scale;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error(CHARTS.exportFailed);
    ctx.scale(scale, scale);
    ctx.drawImage(img, 0, 0, EXPORT_WIDTH, height);
    const png = await new Promise<Blob>((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error(CHARTS.exportFailed))), 'image/png'));
    download(png, e.filename);
  } finally {
    URL.revokeObjectURL(url);
  }
}
