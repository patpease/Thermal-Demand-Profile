/**
 * The product mark, drawn inline rather than loaded as a file.
 *
 * An `<img>` cannot see the theme, and a `<picture>` with
 * `prefers-color-scheme` still breaks when someone has pinned a theme with the
 * toggle. So the mark is inlined and every colour is a token.
 *
 * The drawing lives in `brand/mark.ts`; this passes it the tokens.
 */
import { markInner } from '../brand/mark';

const TOKENS = {
  tile: 'var(--mark-tile)',
  heat: 'var(--mark-heat)',
  cool: 'var(--mark-cool)',
  sim: 'var(--mark-sim)',
  base: 'var(--mark-base)',
};

export function Mark({ size = 40 }: { size?: number }) {
  return (
    <svg
      className="brand-icon"
      viewBox="0 0 70 70"
      width={size}
      height={size}
      aria-hidden="true"
      fill="none"
      // Our own constant markup; the colours are CSS variables.
      dangerouslySetInnerHTML={{ __html: markInner(TOKENS) }}
    />
  );
}
