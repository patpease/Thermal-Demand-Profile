import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

/**
 * The palette is declared in THREE blocks and two of them must stay
 * byte-for-byte equal. Plain CSS cannot share one declaration block between a
 * media query and a bare selector, so the duplication is forced — and a token
 * added to one and not the other produces a colour that falls back to an
 * initial value, which for `fill` is opaque black.
 *
 * This is the failure that a browser does not report and a screenshot in the
 * wrong theme does not catch.
 */

const css = readFileSync(
  resolve(import.meta.dirname, '../src/ui/tokens.css'),
  'utf8',
);

/** Pull the declarations out of the block whose selector line matches. */
function block(startPattern: RegExp): Map<string, string> {
  const from = css.search(startPattern);
  if (from === -1) throw new Error(`No block matching ${startPattern}`);

  // Walk braces from the first `{` after the selector so a nested media query
  // is handled without a CSS parser.
  const open = css.indexOf('{', from);
  let depth = 0;
  let end = open;
  for (let i = open; i < css.length; i++) {
    if (css[i] === '{') depth++;
    else if (css[i] === '}') {
      depth--;
      if (depth === 0) {
        end = i;
        break;
      }
    }
  }

  const body = css.slice(open + 1, end);
  const out = new Map<string, string>();
  for (const m of body.matchAll(/(--[a-z0-9-]+)\s*:\s*([^;]+);/g)) {
    out.set(m[1]!, m[2]!.trim());
  }
  return out;
}

const light = block(/^:root,\n\[data-theme='light'\] \{/m);
const darkMedia = block(/@media \(prefers-color-scheme: dark\) \{/);
const darkStamped = block(/^\[data-theme='dark'\] \{/m);

describe('token declarations', () => {
  it('declares a non-trivial palette in the light block', () => {
    expect(light.size).toBeGreaterThan(10);
  });

  it('the two dark blocks are token-for-token equal', () => {
    // Compare as sorted entries so a reordering is not a failure but a
    // missing or differing token is.
    const a = [...darkMedia.entries()].sort(([x], [y]) => x.localeCompare(y));
    const b = [...darkStamped.entries()].sort(([x], [y]) => x.localeCompare(y));
    expect(a).toEqual(b);
  });

  it('every light token is redefined in dark, and vice versa', () => {
    const lightKeys = [...light.keys()].sort();
    const darkKeys = [...darkMedia.keys()].sort();
    expect(darkKeys).toEqual(lightKeys);
  });

  it('defines no colour only inside a dark block', () => {
    for (const key of darkMedia.keys()) {
      expect(light.has(key)).toBe(true);
    }
  });
});

/** WCAG relative luminance contrast between two #RRGGBB colours. */
function contrast(a: string, b: string): number {
  const lum = (hex: string) => {
    const [r, g, b2] = [1, 3, 5].map((i) => {
      const c = parseInt(hex.slice(i, i + 2), 16) / 255;
      return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
    }) as [number, number, number];
    return 0.2126 * r + 0.7152 * g + 0.0722 * b2;
  };
  const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p) as [number, number];
  return (x + 0.05) / (y + 0.05);
}

/** Hue in degrees from a hex, enough to tell red from blue. */
function hue(hex: string): number {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255) as [number, number, number];
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const d = max - min;
  const h = max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return (h * 60 + 360) % 360;
}

const themes = [
  ['light', light],
  ['dark', darkMedia],
] as const;

describe('contrast, measured rather than judged', () => {
  it('text tokens clear WCAG AA (4.5:1) on the panel and the page', () => {
    for (const [name, map] of themes) {
      for (const text of ['--ink', '--body', '--muted', '--accent']) {
        for (const ground of ['--panel', '--page']) {
          expect(contrast(map.get(text)!, map.get(ground)!), `${name} ${text} on ${ground}`).toBeGreaterThanOrEqual(4.5);
        }
      }
    }
  });

  it('series hues, which also print tile values, clear 4.5:1 on the panel', () => {
    for (const [name, map] of themes) {
      for (const series of ['--heat', '--cool', '--sim', '--dhw-ink', '--ok-ink']) {
        expect(contrast(map.get(series)!, map.get('--panel')!), `${name} ${series}`).toBeGreaterThanOrEqual(4.5);
      }
    }
  });

  it('series marks clear WCAG non-text contrast (3:1) on the panel', () => {
    for (const [name, map] of themes) {
      for (const series of ['--heat', '--cool', '--sim', '--dhw', '--chart-heat', '--chart-cool', '--chart-sim', '--chart-dhw']) {
        expect(contrast(map.get(series)!, map.get('--panel')!), `${name} ${series}`).toBeGreaterThanOrEqual(3);
      }
    }
  });

  it('the primary button reads: --on-accent on --accent', () => {
    for (const [name, map] of themes) {
      expect(contrast(map.get('--on-accent')!, map.get('--accent')!), name).toBeGreaterThanOrEqual(4.5);
    }
  });
});

describe('heat and cool', () => {
  it('heating is warm and cooling is blue in both themes — a physical convention, not styling', () => {
    for (const [name, map] of themes) {
      for (const key of ['--heat', '--mark-heat']) {
        const h = hue(map.get(key)!);
        expect(h < 30 || h > 345, `${name} ${key} ${h}`).toBe(true);
      }
      for (const key of ['--cool', '--mark-cool']) {
        const h = hue(map.get(key)!);
        expect(h, `${name} ${key}`).toBeGreaterThan(185);
        expect(h, `${name} ${key}`).toBeLessThan(215);
      }
    }
  });

  it('the accent is never a series hue: at least 40 degrees from every one (owner, 15 Oct 2026)', () => {
    for (const [name, map] of themes) {
      const accent = hue(map.get('--accent')!);
      for (const series of ['--heat', '--cool', '--sim', '--dhw', '--chart-heat', '--chart-cool', '--chart-sim', '--chart-dhw']) {
        const d = Math.abs(accent - hue(map.get(series)!));
        expect(Math.min(d, 360 - d), `${name} accent vs ${series}`).toBeGreaterThanOrEqual(40);
      }
    }
  });

  it('domestic hot water is its own hue, never the heating hue', () => {
    for (const [, map] of themes) expect(map.get('--dhw')).not.toBe(map.get('--heat'));
  });
});
