/**
 * The product mark — a phase 00 STAND-IN (`BRAND.markIsPlaceholder`).
 *
 * The year chart in miniature: cooling rising above a centre line, heating
 * falling below it, and the overlap where both run at once. Drawn on the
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
    `<path d="M10 35C20 35 24 15 35 15S50 35 60 35Z" fill="${c.cool}"/>`,
    // Heating: winter at both ends, below the line.
    `<path d="M10 35V53C16 53 20 41 27 35ZM60 35V53C54 53 50 41 43 35Z" fill="${c.heat}"/>`,
    // Simultaneous: the shoulders, where both run.
    `<path d="M21 35C23 31 25 28 27 26V35ZM49 35C47 31 45 28 43 26V35Z" fill="${c.sim}"/>`,
    `<path d="M8 35H62" stroke="${c.base}" stroke-width="2.5" stroke-linecap="round"/>`,
  ].join('');
}

/** A standalone SVG file of the mark. */
export function markSvg(c: MarkColours, size = 70): string {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 70 70" fill="none">${markInner(c)}</svg>\n`;
}
