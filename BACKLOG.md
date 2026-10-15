# Backlog

The phases are PLAN.md §11, in order, one at a time; each stops for the
owner's go-ahead. Engine and tests before UI; live network calls last.

| Phase | What | State |
|---|---|---|
| 00 | Scaffold: Vite + React 19 + TS, vitest, wrangler (three quiet-failure settings), tokens, mark, CSP without `unsafe-inline` | **Done** |
| 01 | `@peasestudio/weather`: EPW, DDY, Open-Meteo year, geocoder, derived design conditions; restore RH, DNI, DHI | **Done** |
| 02 | Engine: geometry → five surfaces → UA; two-zone 5R1C with components; DHW; type-mix blend; golden case vs Thermal Network archetypes | Next |
| 03 | RTS design days: clear sky, CTS, RTF, ASHRAE heating, latent; golden case = Fundamentals Ch. 18 RTS example | Blocked on CTS/RTF tables |
| 04 | Design and typical days, Simple/Detailed, metrics, Learn tab with scope and limitations | |
| 05 | Current-weather TMY: 10-year composite, edge-cached | Needs ISO 15927-4 details |
| 06 | Input rail: all groups, type mix editor, source chips, IP/SI | |
| 07 | Charts: year + heat map, design, typical, frequency + HRC sizing, monthly; PNG/SVG export | |
| 08 | CSV, share link, phone layout, "copy as API run" | |
| 08b | API and MCP: engine in Worker, service-binding fan-out, keys + Durable Object counter, `/mcp`, CPU-budget CI test, browser = Worker golden test | |
| 09 | Future weather: morphed EPW path, labelled | |
| 10 | Validation and launch: EnergyPlus spot checks, custom domain | Blocked on the real mark |

## Phase 00 — done

- npm workspace: `packages/weather` is `@peasestudio/weather`, holding only
  the `WeatherYear` shape so far.
- `wrangler.jsonc` with `main`, `run_worker_first`, `not_found_handling:
  "none"`, `workers_dev: false`, `previews: {}`, custom domain
  `thermaldemand.peasestudio.com`.
- Worker: `index.ts` adapter over `handler.ts`; security headers on every
  response; `/api/*` and `/mcp` 404 as JSON; `no-store` on any non-2xx asset.
- Tokens in three blocks (mockup palette on Heat Balance's ground), contrast
  measured in `tests/tokens.test.ts`. One correction: DHW text takes
  `--dhw-ink` (#8A5F0E); the mockup's #B07A12 is 3.54:1 on the panel.
- A stand-in mark (`BRAND.markIsPlaceholder`), favicons from `brand:icons`.
- The shell: header (IP/SI, theme, and disabled Share, API, Export until their
  phases), an empty workbench, the footer (Learn link + Open-Meteo only).
- Verified: typecheck, 34 tests, build; `wrangler dev` on 8791 (CSP on `/`,
  JSON 404 on `/api/x` and `/mcp`, `no-store` on a missing asset); Chromium at
  1440 and 390 px in both themes, no horizontal scroll, no console errors.

## Phase 01 — done

- `packages/weather`: `WeatherYear` (8 series, standard time, 8760, fill
  counts), psychrometrics (ASHRAE Fundamentals Ch. 1), EPW reader (all
  series, missing markers, 29 Feb, weekday, header design conditions and
  ground temperatures), DDY reader (heating 99.6/99, annual cooling
  0.4/1/2 with MCWB, monthly cooling with taub/taud), Open-Meteo year and
  geocoder, derived design conditions (annual and monthly, ASHRAE Ch. 14
  definitions, labelled "Derived").
- Relay: `/api/geocode` (ranks the named state/country first, keeps the
  alternatives) and `/api/weather?lat&lon[&year]` (1940 – last complete
  year), host-pinned, edge-cached 30 days on 2 dp coordinates. Wired in the
  Worker and the dev server; no UI yet.
- `npm run check:weather -- file.epw [file.ddy]`.
- Verified: typecheck, 96 tests, build. Live through `wrangler dev`: geocode
  Boston → Massachusetts first; 2024 Boston year 200 in 1.3 s cold, a
  neighbour 0.01° away 6 ms from the edge cache; 274 KB JSON; no gaps; GHI
  symmetric about solar noon in standard time. Against the real Boston Logan
  TMYx (not committed): 8760 hours, no problems, header conditions and all
  114 DDY design days read, monthly taus match the DDY's own comments.
- Moved to phase 05 as planned: the 10-year typical year. Zip handling for a
  dropped Climate.OneBuilding archive moves to phase 06 (the drop zone).

## Open items — need the owner, not a guess

- **ASHRAE CTS and RTF tables** (Fundamentals Ch. 18 representative tables)
  for phase 03. To be supplied if they cannot be sourced citeably.
- **DHW intensities by building type**, with citations (phase 02).
- **ISO 15927-4** month-selection details for the typical year (phase 05).
- **The product mark.** The stand-in is the year chart in miniature. Owner
  (15 Oct): fine for now — flag it explicitly at phases 07, 08, 08b and
  before launch (10), where it blocks.
- **Repo name.** The hand-off names `thermal-demand-profile-studio`; the work
  lives in `patpease/Thermal-Demand-Profile` as instructed.
- ~~Accent equals cooling blue~~ — decided 15 Oct: a highlight never matches
  a chart colour. The accent is violet (#5B4A8B light, #B7A6E8 dark).

## Deferred (not v1, PLAN §12)

Process loads (v2) · built-in future-weather morph · per-type result columns ·
paid plan / batch cap 50 · R2-stored result links · commercial Open-Meteo
licence.
