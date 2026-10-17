/**
 * Writes the favicons from brand/mark.ts. Run after changing the mark; the
 * mark test fails until you do.
 */
import { writeFileSync } from 'node:fs';
import { resolve } from 'node:path';

import { MARK_REVERSED, MARK_STANDARD, markSvg } from '../src/brand/mark.ts';

const out = (name: string) => resolve(import.meta.dirname, '../public', name);
writeFileSync(out('icon.svg'), markSvg(MARK_STANDARD));
writeFileSync(out('icon-dark.svg'), markSvg(MARK_REVERSED));
console.log('Wrote public/icon.svg and public/icon-dark.svg');
