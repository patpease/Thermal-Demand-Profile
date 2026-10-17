# Mark options (17 Oct 2026)

Candidates to replace the phase 00 stand-in (`BRAND.markIsPlaceholder`).
Each is on the suite's 70-unit dark tile, with a reversed (light tile)
version, in the mark's existing colours. `options.png` shows them at 120,
32 and 16 px on light and dark pages.

- **A · The wave** — the stand-in simplified: cooling's summer hump above
  the line, heating's winter troughs below, no simultaneous shoulders.
  Reads best at 16 px.
- **B · The year in bars** — the year chart's mirrored daily peaks: seven
  months, cooling up and heating down.
- **C · The heat map** — seasons across, times of day down; green where
  heating and cooling both run.

Picking one: port its drawing into `src/brand/mark.ts`, run
`npm run brand:icons`, flip `markIsPlaceholder`; `tests/mark.test.ts`
checks all three.
