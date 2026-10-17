# Design system — layout and touch

The palette, both themes and the contrast corrections are documented where they
are declared, in `src/ui/tokens.css`. This file covers layout. The rules follow
Heat Balance Studio's `docs/design-system.md`, so the suite behaves as one on a
small screen. The mockups are in `docs/mockups/` (PNG renders and the
`.dc.html` source, whose values are illustrative only).

## Breakpoints

| Width | Measured against | What changes |
|---|---|---|
| 1100px | viewport | At and above: the 360px input rail sits beside the results (PLAN §9). Below: one column. |
| 640px | viewport | Phone: results first, 2-column tiles, pill tabs, inputs in a bottom sheet, a sticky Share / Export CSV bar, 16px gutter. |

A custom property cannot be used in a media query, so these are numbers, listed
in `tokens.css` too, and `styles.css` must agree.

## Tokens (layout)

| Token | Value | Why |
|---|---|---|
| `--gutter` | 20px, 16px under 640px | Page padding. |
| `--rail` | 360px | The input rail on a desk. |
| `--tap` | 44px | Smallest touch target: Apple's 44pt, WCAG 2.5.5 AAA. |
| `--field-font-touch` | 16px | Below this, iOS Safari zooms the page when a field takes focus. |

## Touch

Touch rules key on `@media (pointer: coarse)`, never on width: a narrow window
on a desk has a mouse, and a tablet in landscape does not.

- Every `input`, `select` and `textarea` renders at `--field-font-touch`.
- Every button is at least `--tap` tall.
- `index.html` sets `viewport-fit=cover`; `.app` pads with `env(safe-area-inset-*)`.
- A chart that scrubs sideways takes `touch-action: pan-y`, never `none`.

## Charts and exports

- A chart is drawn at the width it is shown, not a desktop picture scaled down.
- **A box that measures 0 is desktop, not phone.** jsdom reports every width
  as 0, and an export's off-screen copy relies on measuring wide.
- **An export is never the phone layout.** It mounts a desktop copy off screen
  and shoots that, resolving tokens against the LIGHT palette.
- Exports carry only a small weather-source caption — never scope text.

## Checking a layout change

Tests cannot see a layout. After any layout change, open the production build
(`npm run preview:worker`) at 360, 390 and 430px and at 1024 and 1440px, in
both themes and both unit systems, with no horizontal scroll.
