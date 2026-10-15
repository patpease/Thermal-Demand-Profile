# Thermal Demand Profile Studio

What will this building need from its plant, every hour of the year? Location,
a type mix and a few geometry numbers in; an 8760 heating, cooling and DHW
profile, design days, typical days, load frequency with HRC sizing, and a CSV
out. In the browser, and the same engine through a REST API and MCP. For energy
engineers, modelers and MEP engineers. Nothing uploaded, nothing kept. MIT.

It is a **Cloudflare Worker with static assets, not a Pages site.** A
`functions/` directory is ignored here. The entry point is `worker/index.ts`;
everything it decides is in `worker/handler.ts`, where the suite can reach it.

**Read this file first.** `PLAN.md` is the settled v1 spec (D1–D16) — every
decision in it is final. `BACKLOG.md` is the phase list, what is done, and the
open items that need the owner. Mockups: `docs/mockups/` (PNG renders and the
`.dc.html` source; the source is a mockup runtime, and its numbers are a toy
model — never ship them or test against them).

## Layout

```
packages/weather/   @peasestudio/weather (D10), an npm workspace. EPW, DDY,
                    the Open-Meteo year, TMY build, geocoder. Pure.
src/model/          types, inputs, defaults, the 15 types, type mix. No React.
src/engine/         geometry → surfaces → UA, two-zone 5R1C, DHW, the term
                    reducer, metrics, CSV. Pure: the SAME module runs in the
                    browser's Web Worker and in the Cloudflare Worker.
src/engine/rts/     design days: ASHRAE heating, RTS cooling, CTS/RTF.
src/climate/        relay.ts: ALL relay judgement. The Worker and the Vite dev
                    server are adapters over it.
src/charts/         hand-drawn SVG, no chart library (D11).
src/ui/             App, rail, tiles, tabs, tokens.css, theme, the mark.
src/io/             share link, CSV export, PNG/SVG export, "copy as API run".
src/config/         branding.ts, copy.ts (every sentence the tool says).
src/education/      the Learn tab: methods, citations, scope and limitations.
src/brand/          the mark, drawn once; `npm run brand:icons` writes favicons.
worker/             index.ts (adapter) and handler.ts (the judgement).
tests/              vitest. Node by default; a DOM test opts in with a docblock.
```

## The rules

1. **Canonical SI, converted at the display edge.** W, K, °C, m², W/m²K. IP is
   a display transform, never storage. Default display is IP. A temperature and
   a temperature difference are different quantities. The U ⇄ R field is a
   reciprocal — a unit bug there is silent and large; test both directions.
2. **One unit system on screen at a time.** Anything printed with a unit reads
   it from `LABELS[units]`; a temperature literal in JSX is a bug.
3. **Results are a reduction over labelled term functions** (Heat Balance's
   `balance.ts`), never one UA and one gain. Every hour reports every term;
   stacked charts and CSV component columns sum to the totals.
4. **Two calculations, one input set.** Design days: ASHRAE steady state for
   heating, RTS for cooling. The 8760: two-zone ISO 13790 5R1C. **RTS never
   drives the 8760** (ASHRAE: it "should not be used for annual energy
   simulations").
5. **Headline peaks are design-day values.** The 8760's highest hour is
   labelled **"coincident peak"**, as a subline or a secondary row.
6. **DHW is its own column**, never folded into space heating, with one
   annual peak. In the summary table it sits in the heating column with the
   cooling column blank. **Process cooling** is a "—" placeholder (v2).
   **There is no balance-point temperature anywhere in this tool.**
7. **Form factor = thermal envelope area ÷ GFA, and it is an input** (D16). No
   net floor area, no wall-to-floor ratio. Type mix: 1–5 types by % of GFA,
   summing to 100, blended onto one envelope.
8. **A number badged with a standard is cited.** If a value cannot be cited,
   stop and ask the owner; record it in `BACKLOG.md`. Never a plausible default.
9. **Scope and limitations live only on the Learn tab.** Never in the header,
   footer, CSV or chart exports. `tests/shell.test.tsx` checks the chrome.
10. **The palette is declared three times** in `src/ui/tokens.css`: light, dark
    in a guarded media query, dark on a bare `[data-theme='dark']`. Add a
    colour to all three, by hand. `tests/tokens.test.ts` checks the dark blocks
    match and measures contrast.
11. **The Worker is an adapter.** No `unsafe-inline` in the CSP; the only
    third-party origins are Cloudflare's analytics beacon, and
    `tests/worker.test.ts` fails if another appears.
12. **Browser engine = Worker engine**, enforced (phase 08b) by a byte-identical
    CSV golden test.
13. **Generated data is never edited by hand.** Edit the source, re-run the
    generator, commit both.

## Verifying a change

```bash
npm run typecheck && npm test && npm run build
npm run preview:worker   # the ONLY place the CSP and the routes are true
```

**A green suite is not evidence the browser works, and a green build is not
evidence the deploy works.** For anything visible, open it at desktop and at
390px, in both themes.

Ports, all `strictPort` so a clash fails loudly: `npm run dev` **5187**,
`npm run preview` **4187**, `preview:worker` **8791**. The siblings hold
5183–5186, 4183–4186 and 8787–8790.

**Measure performance on the production build only.** The API's budget (PLAN
§8): one run plus its CSV in ≤ 8 ms, checked in CI from phase 08b.

**Stop `wrangler dev` by PID**, never `pkill -f "wrangler dev"` from a shell
whose own command line contains that string — it kills the shell. Killing
`workerd` alone is not enough; the wrangler node process respawns it.

## Things that look right and are not

Inherited from the siblings, each a shipped bug there:

- **`<img src>` for the product mark.** An image cannot see a theme pinned with
  the toggle. The mark is inlined in `ui/Mark.tsx`, every colour a token.
- **`color-scheme: light dark` alone.** A dark-OS viewer who pins light gets
  dark system widgets. `styles.css` sets the scheme from `data-theme`.
- **A cache rule that matches a PATH applied to a FAILURE.** `_headers` stamps
  `/assets/*` immutable, and that matched the 404 too — a blank page for a
  year. The Worker sets `no-store` on any non-2xx.
- **`not_found_handling: "single-page-application"`.** A missing asset answers
  200 with the HTML shell. It is `"none"` here.
- **Blocking Cloudflare's analytics beacon in the CSP** does not disable
  analytics; it logs a CSP error on every page view. Both origins are allowed.
- **A literal `style="…"` in emitted markup** is refused by the CSP. React's
  style prop goes through the CSSOM and is fine; an export must write SVG
  presentation attributes.
- **Silently taking the geocoder's first result.** "Boston, Massachusetts"
  returns Boston then Pittsfield. Show the match and offer the alternatives.
- **Open-Meteo applies one UTC offset to a whole response**, whichever is in
  force when asked. Ask in UTC and shift to the site's STANDARD time. Drop 29
  February.
- **EPW's 99.9 is a VALUE, not a blank**, and a DDY regex must be anchored or
  it reads a wind speed as a temperature.
- **A `<select>` whose value matches no option** shows the first option.
- **A panel that prints a number and never asked for `units`.**
- **A box that measures 0 is desktop, not phone**, and **an export is never
  the phone layout.**

Found here:

- **The mockup's DHW ochre fails as text.** #B07A12 is 3.54:1 on the panel.
  It stays the DHW *mark*; DHW text takes `--dhw-ink` (#8A5F0E, the mockup's
  own darker ochre, 5.36:1).
- **`npm install` from no lockfile crashed** (`Cannot read properties of null
  (reading 'edgesOut')`, npm 10's peer-set resolver on vitest's optional peers).
  The lockfile was seeded from Heat Balance Studio's; keep it committed.

## The phone layout

Under 640px: results first, 2-column tiles, pill tabs, inputs in a bottom sheet
(stepped groups, 44px targets, 16px fields), a sticky Share / Export CSV bar,
`touch-action: pan-y` on scrubbable charts. `docs/design-system.md` has the
rules.

## Where the detail lives

| Question | File |
|---|---|
| The settled decisions and the method | `PLAN.md` |
| What is done, what is next, what needs the owner | `BACKLOG.md` |
| The three Worker settings that fail quietly | `wrangler.jsonc` |
| The palette, both themes, the contrast corrections | `src/ui/tokens.css` |
| Breakpoints, touch targets, exports | `docs/design-system.md` |
| Every sentence the tool says | `src/config/copy.ts` |
