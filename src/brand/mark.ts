/**
 * The product mark — option A, "the wave" (owner, 17 Oct 2026; the options
 * are in `docs/mockups/mark-options/`).
 *
 * The year in miniature: cooling's summer hump above a centre line, heating's
 * winter troughs below it. Two colours and heavy forms so it reads at 16 px. Drawn on the
 * suite's 70-unit tile (Psychrometric Studio, ZEEL, Thermal Network Studio).
 *
 * Drawn once here and used two ways: the header (`ui/Mark.tsx`, colours as
 * tokens so it follows the theme) and the favicons (`public/icon*.svg`,
 * literal colours, written by `npm run brand:icons` and checked against this
 * by `tests/mark.test.ts`).
 */
export interface MarkColours {
  readonly tile: string;
  readonly heat: string;
  readonly cool: string;
  /** Unused since option A (two colours); kept so the palette's mark tokens stay one set. */
  readonly sim: string;
  /** The centre line. */
  readonly base: string;
}

/** On the dark ink tile: the standard mark. */
export const MARK_STANDARD: MarkColours = { tile: '#0C2A24', heat: '#C8775C', cool: '#7AA8BF', sim: '#55C0A5', base: '#FBF9F3' };
/** On the light tile: the reversed mark, for dark surroundings. */
export const MARK_REVERSED: MarkColours = { tile: '#FBF9F3', heat: '#A8462E', cool: '#2F6E8A', sim: '#2F7D6E', base: '#0C2A24' };

/** The mark's inner markup on the 70 × 70 grid. */
export function markInner(c: MarkColours): string {
  return [
    `<rect width="70" height="70" rx="15" fill="${c.tile}"/>`,
    // Cooling: a summer hump above the line.
    `<path d="M9 35C21 35 23 11 35 11S49 35 61 35Z" fill="${c.cool}"/>`,
    // Heating: winter at both ends, below the line.
    `<path d="M9 35V58C15 58 19 46 23 35ZM61 35V58C55 58 51 46 47 35Z" fill="${c.heat}"/>`,
    `<path d="M7 35H63" stroke="${c.base}" stroke-width="3.5" stroke-linecap="round"/>`,
  ].join('');
}

/** A standalone SVG file of the mark. */
export function markSvg(c: MarkColours, size = 70): string {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 70 70" fill="none">${markInner(c)}</svg>\n`;
}
