# Backlog

The phases are PLAN.md §11, in order, one at a time; each stops for the
owner's go-ahead. Engine and tests before UI; live network calls last.

| Phase | What | State |
|---|---|---|
| 00 | Scaffold: Vite + React 19 + TS, vitest, wrangler (three quiet-failure settings), tokens, mark, CSP without `unsafe-inline` | **Done** |
| 01 | `@peasestudio/weather`: EPW, DDY, Open-Meteo year, geocoder, derived design conditions; restore RH, DNI, DHI | **Done** |
| 02 | Engine: geometry → five surfaces → UA; two-zone 5R1C with components; DHW; type-mix blend; golden case vs Thermal Network archetypes | **Done** — defaults partly open |
| 03 | RTS design days: clear sky, CTS, RTF, ASHRAE heating, latent; golden case = Fundamentals Ch. 18 RTS example | **Built — cooling on the Ch. 18 tables (17 Oct); golden case = the §9.1 example** |
| 04 | Design and typical days, Simple/Detailed, metrics, Learn tab with scope and limitations | |
| 05 | Current-weather TMY: 10-year composite, edge-cached | **Done** — method gaps listed below |
| 06 | Input rail: all groups, type mix editor, source chips, IP/SI | **Done** — envelope waits on cited defaults |
| 06c | Envelope defaults by vintage / code basis: U wall, window, roof, ground and SHGC, with the vintage selector on the rail (owner, 16 Oct: a later phase; needs the cited source, proposed PNNL's prototype scorecards) | |
| 07 | Charts: year + heat map, design, typical, frequency + HRC sizing, monthly; PNG/SVG export | **Done** — the mark in exports is the placeholder |
| 08 | CSV, share link, phone layout, "copy as API run" | **Done** |
| 08b | API and MCP: engine in Worker, service-binding fan-out, keys + Durable Object counter, `/mcp`, CPU-budget CI test, browser = Worker golden test | **Done** — free-plan CPU knowingly over (owner) |
| 09 | Future weather: morphed EPW path, labelled | **Moved to v2** (owner, 16 Oct 2026) — a dropped EPW, future or not, already runs; v2 adds the scenario and horizon labels |
| 10 | Validation and launch: EnergyPlus spot checks, custom domain | Mark settled (17 Oct); waits on Cloudflare setup and the EnergyPlus method |

## Phase 10 — PNNL prototype check (17 Oct 2026)

`npm run validate:pnnl` → `docs/validation/pnnl.md` (back-end, never
`npm test`). 90.1-2019 Medium office and Stand-alone retail in Buffalo 5A,
Atlanta 3A, Tucson 2B, on PNNL's own TMY3 years, against PNNL's published
EnergyPlus outputs (delivered coil and water-heater energy). Recorded, not
tuned to.

- Re-run 18 Oct 2026 with the 2 h morning warm-up (R3); figures below are
  that run's.
- **Cooling reads high in every case**: ×1.09–1.40 with the prototype's
  gains; ×0.93–1.23 with the tool's type defaults.
- **Heating**: office ×0.74–0.89 (low); retail ×1.28–1.50 in 5A/3A and
  ×5.6 in Tucson (1.1 kWh/m² published — a small number).
- **DHW**: office ×1.5–1.6 and retail 0 on the ComStock default. **Replaced
  (owner, 17 Oct)**: commercial DHW defaults are now PNNL 90.1-2019's
  (`data/dhw/pnnl-dhw.csv`, 14 prototypes × 15 zones; office = Medium +
  Large, restaurant = sit-down + fast food, hotel = small + large,
  floor-area-weighted — the tool's choice; 1A is Miami). The DHW rows of
  this check are now circular (retail 1.00, office 0.91 from the blend).
  Moves: strip mall 61 → 1.9, primary school 10.4 → 4.0, hospital 17 → 11
  kWh/m² (3A). Supermarket and homes keep the stock.
- **Design days**: 0.38–0.63 of PNNL's summed heating coils, 0.80–0.95 of its
  cooling coils; close to PNNL's zone sensible design sums.
- Not matched (listed in the report): schedules, scheduled/wind infiltration,
  plenums, skylights, absorptance 0.70 vs light/dark, mass class, HVAC system
  effects (reheat, economizer, fan heat). Hourly shape is not checked.
- **For the owner**: whether any of these gaps should move the model (e.g.
  retail DHW default, an absorptance input), or stay recorded.

## Review — owner comments (post-launch)

Logged as raised; no code changes until the owner says go. Read: bug, UX,
method or question. Status: fix now, needs a decision, later/v2, done.

| # | Comment (owner) | Read | Status |
|---|---|---|---|
| R1 | Move the Learn tab, on mobile, up to the row with units and light/dark. Replace the inline building info with a Stats tab. Do the same on desktop. | UX. Learn is a header button beside IP/SI and the theme toggle (desk and phone), pressed while open (accent, a selection); "This building's numbers" is the new **Stats** tab, last in the tab row (`ui/StatsPanel.tsx`). Learn keeps method, sources, scope and limitations. Phone summary card unchanged. | **Done** (owner confirmed the read) |
| R2 | Replace the hot water assumptions often blank in ComStock with PNNL's, resolving retail's blank and refining the rest. | Method. Commercial types with a PNNL 90.1-2019 prototype take its delivered water-heater energy per m², by zone; supermarket (no prototype) and residential keep the stock. | **Done on the branch** — merge after the PNNL check is re-run (owner) |
| R3 | The coincident heating and cooling peaks above the design day are unexpected — likely the morning spikes. Test an optimal start default: HVAC on 1.5 h before occupancy; research the strategy; two examples for review. | Method. Experiment only (`npm run experiment:optimal-start`, `docs/experiments/optimal-start.md`), the test office in Boston 2024 and Atlanta TMY3. Heating peak ÷ design 1.74 → 1.49 (1.5 h step) → 1.40 (2 h step, PNNL non-optimum); cooling 1.24 → 1.07. The rest is mass recovery after setback (Mondays). Cited default: PNNL-23269 §2.4.5's 2 h; outdoor air closed in warm-up (90.1 §6.4.3.4.2). | **Built on the branch (not on main).** Decided (owner, 18 Oct): 2 h, citing PNNL-23269 §2.4.5; a step to occupied setpoints (90.1 §6.4.3.3.3, Guideline 36); outdoor air closed until occupancy; the design day stays the steady state. Built: `control.warmupHours` (`WARMUP` in `model/defaults.ts`, cited), applied in `engine/blend.ts` before every HVAC start; design days unchanged. Test office, Boston 2024: coincident heating 1,482 → 1,188 kW (design 850), cooling 1,640 → 1,416 kW (design 1,323); annual heating 12.3 → 13.1, cooling 45.7 → 46.2 sensible kWh/m²; simultaneous 518 → 560 h. |
| R6 | Warm-up info on Learn only, no rail row; engine version 0.3.0 on the next push to main. | UX / housekeeping. `ENGINE_VERSION` 0.2.0 → 0.3.0 (the CSV header's engine line). | Done on the branch |
| R4 | Show the weather on the design day and on the coincident-peak day: is a colder/warmer day part of the cause? | Method. Experiment (`npm run experiment:peak-weather`, `docs/experiments/peak-weather.md`). **No**: both coincident days are milder than design (steady state at that hour 8–10% below the design day). Every coincident peak falls on a **Monday** (weekend setback). Mondays left out, with the 2 h warm-up: heating 0.95 (Boston) / 0.84 (Atlanta) of design, cooling 1.00 / 0.98. | Findings for review |
| R5 | Five zones in the 8760: a core and four perimeter zones, one per face (N/E/S/W), corners mitred at 45°, 15 ft (20 ft as a sensitivity); per-zone heating and cooling in the same hour counts as simultaneous. | Method. Experiment only, behind `run(…, { zones: 'five' })` (default two; the app, API and CSV unchanged, two-zone bytes identical). `npm run experiment:five-zones`, `docs/experiments/five-zones.md`, test office + 2 h warm-up. Annual heating +7% (Boston) / +5% (Atlanta), cooling +3% / +1%; coincident peaks −4% / 0% heating, 0% cooling; simultaneous energy +114% / +38% (zone-against-zone hours 0 → 235 / 38); suggested HRC 11.3 → 14.4 tons (Boston), 9.2 → 9.2 (Atlanta). Converges ≤ 5 sweeps every hour. | **Default since 18 Oct (owner)**: `run` defaults to five zones; too small → two-zone model; peak = Σ zones + coil at the worst hour. Test office (Boston 2024): heating 13.1 → 14.0, sensible cooling 46.2 → 47.7 kWh/m²; coincident heating 4,053 → 3,903 kBtu/h; simultaneous 560 → 894 h; HRC 11.3 → 14.4 tons. |
| R7 | The example's gross floor area shows as 250003 ft² — a conversion hiccup. | Bug (display). The example was authored in m²: 23,226 m² IS 250,003 ft², and the field shows big numbers in full (rounding them would move what a user types, 123,456 → 123,500 on blur). Fixed at the source: the example (and the test fixture) is authored as 250,000 ft² exactly, 23,225.76 m²; SI still shows 23,226. Share links carry seven significant figures (six could not hold it; old links still open). Engine goldens unchanged (0.001%). | **Done** — merged to main 21 Oct 2026 |
| R8 | Read Spitler, Fisher and Pedersen (1997), *The Radiant Time Series Cooling Load Calculation Procedure* (ASHRAE Trans. 103(2), RP-875); compare its guidance to our RTS and suggest changes, toward resolving coincident > design. | Method / question. Our RTS follows the paper: periodic CTS, steady-periodic day, constant room temperature all 24 h, solar RTF on beam only, diffuse and conduction on nonsolar. Splits are Ch. 18 (2021), which supersede the paper's provisional Table 1. The paper's RTS assumes no setback, so the Monday recovery is outside its scope. Its validation finds RTS ≥ heat balance at the peak, except at high glazing. That gives a test: run the 5R1C on the design day, steady periodic, at a constant setpoint, and compare. | Suggestions for review (owner, 19 Oct) |
| R9 | Default setpoints: heating 72 °F occupied / 70 °F setback, cooling 74 / 76 °F. Less efficient, but typical in practice and a good basis for thermal demand. Rerun coincident vs design. | Method (owner decision, cited as such). `COMMERCIAL` in `model/buildingTypes.ts` (offices, retail, restaurant, supermarket, schools, outpatient); hospital, hotel and homes unchanged. Test office, Boston 2024, 2 h warm-up: design heating 2,900 → 3,015 kBtu/h, cooling 376 → 385 tons; **coincident heating 3,903 → 2,520 kBtu/h (0.84 of design), cooling 403 → 371 tons (0.96)**; the peak is no longer a Monday. Atlanta: 0.87 / 0.96. Annual heating 14.0 → 21.1, sensible cooling 47.7 → 57.1 kWh/m²; simultaneous 894 → 1,529 h; HRC 14.4 → 16.4 tons. Hospital 72 °F heating and cooling year round; hotel 72 / 74 °F year round (owner, same day; hospital, Boston test building: heating and cooling in the same hour, in different zones, 5,215 h). | **Done** — merged to main 19 Oct 2026 |
| R10 | On the yearly chart, add DHW as a fourth element; it is heating, so below the line. | UX. The year chart's daily peak hot water, dashed below the line with heating (`--chart-dhw`, as typical days and the day panel draw it), in the legend, tooltip, hidden table and export; title "daily peak heating and hot water below the line". | **Done** — merged to main 21 Oct 2026 |
| R11 | Hospitals: far more reheat in practice than modelled. Put all equipment power (total on the full floor area) in the four perimeter zones only; without internal gains the core is overcooled by outdoor air and needs reheat. Test locally before deploying. | Method. Experiment (21 Oct): alone it LOWERED hospital heating (39.9 → 32.8 kWh/m², Boston): the core reheated a little, the perimeter zones, which carry the winter heating, gained the equipment. Supply airflow (R12) is what drives reheat. | **Skipped (owner, 21 Oct)** — the hook was removed |
| R12 | Hospitals' supply airflow is much higher than offices', which drives reheat. Add a supply airflow input to section 5; default what the tool calculates today; users may overwrite it. Then (21 Oct): keep supply = outdoor air for every type but the hospital; hospital 1 cfm/ft² supply, outdoor air roughly 0.5 cfm/ft² per ASHRAE 170, so the mixed air the coil brings to supply is worked out every hour. | Method + UX. Per-type "Supply airflow" in section 5 (cfm/ft² · L/s·m²), API `supply_airflow`, share link, Learn. Default = the outdoor air (chip "derived"), except the **hospital: 0.5 cfm/ft² outdoor air, 1.0 cfm/ft² supply** (owner, chip "default"). Every zone gets the whole supply at 55 °F and reheats what it does not need; the coil takes the hour's mixed air (`coil.mixedAirC`: outdoor after recovery + return, by flow) to 55 °F; never netted. Non-hospital results byte-identical. Hospital, Boston: heating 39.9 → 418 kWh/m² (core reheat 0 → 199), cooling 116 → 244; design 2,871 → 9,647 kBtu/h and 419 → 931 tons; coincident 9,634 kBtu/h and **1,188 tons** — the coil's return-air load, which RTS's block nets (open question below). Atlanta: coincident heating 9,034 > design 8,040, its coldest TMY3 hour (9 °F) below the 21 °F design. `docs/experiments/hospital-reheat.md`. | **Done** — merged to main 21 Oct 2026; open: should RTS count the coil's return-air load without netting at the block? |
| R13 | Before the merge: a BETA tag next to the tool name in the header, styled as peasestudio.com does it. | UX. A status pill beside the h1 on the app and the API page (`HEADER.status`, `.status-tag`), drawn as the site's tool cards draw theirs: mono, 10 px, uppercase, 0.08em tracking, 1 px outline, muted ink — not the accent (rule 10). Wraps under the name on a phone. | **Done** — merged with R10 and R12 (owner, 21 Oct) |
| R14 | Yes: the design day should count the coil's return-air load without cancelling the reheat. | Method. RTS keeps perimeter, core and coil apart (`month.zones`, the unclipped loads); the block is the coil plus each zone's cooling, and a zone the supply overcools that hour adds nothing. Components still sum to the total. Offices: design days unchanged (test office 385 tons). Hospital, Boston: 931 → **1,051 tons** (coincident 1,188); Atlanta 901 → 1,014 (coincident 1,071). | **Done** — merged to main 21 Oct 2026 |
| R15 | Add schedule edits — likely a new section: let users switch weekends on/off and add summer break, holidays and other shifts that change the load results. | UX + method. A new rail section, **Schedules**, per type in the mix: (1) weekend **on/off** (today's `weekend: 'same' \| 'setback'`, fixed by the archetype); (2) **occupied hours** (HVAC start/end; a second shift); (3) **closures by date** — holidays and a seasonal break (e.g. a school's summer), run as a setback day. Every day type drives the same schedules the engine already reads: HVAC (setpoints, outdoor air, warm-up), occupancy, lighting, equipment, and hot water, which today draws the same 7 days a week (the DHW weekend gap). Carried by the share link, the API and the CSV's `#` lines; the design days stay as they are (rule 4). Open for the owner: defaults (today's archetypes unchanged? a holiday calendar — none, or US federal? a school summer break, and its source; rule 8); whether PNNL's weekend/holiday profiles replace the 03:00 stand-in. Start as an experiment on the test office and a primary school. | Logged (owner, 29 Oct) — not started |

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
  **Replaced 17 Oct 2026 by option A, "the wave"** (owner's pick of three,
  `docs/mockups/mark-options/`); the flag is false.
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

## Phase 02 — done

- Engine: `run(input, weather)` → heating, sensible and latent cooling, DHW,
  simultaneous, occupied, per-zone series and per-term components, 8760 each.
  Geometry, sun position and surface irradiance (Ch. 14), sol-air (Ch. 18),
  ISO 13790 5R1C with ideal loads, perimeter/core coupling, attribution,
  latent, DHW with mains correlation, type-mix blend, stock check.
- Data: Heat Balance Studio's gain sheets and importer (`import:gains`);
  ComStock/ResStock stock vendored from Thermal Network Studio
  (`stock:vendor`, `import:stock`) — DHW default and stock band.
- Fixtures: Boston 2024 ERA5 (Open-Meteo, CC BY 4.0) and NLR AMY2018 5A.
- Verified: typecheck, 140 tests, build. Golden case: the copied TNS 1R1C
  reproduces its fit exactly; this engine on the same building 0.933 heating,
  0.819 cooling (pinned, explained in the test).
- Measured: one run 35–110 ms in Node (warm to cold). The API budget is
  8 ms per run + CSV on the production build — optimise in 08b.

## Phase 03 — built, cooling waiting on tables

- `designDays()`: condition resolver (DDY > EPW header > derived, with
  bases), τ fit to the clearest days, ASHRAE clear sky and daily-range
  profile, steady-state heating (slab by F-factor when given), RTS cooling
  for May–October with components summing exactly, latent from people,
  infiltration and outdoor air at the MCWB humidity.
- The RTS method is tested on synthetic series: components sum to totals,
  a day's load equals its gain, delay never raises the peak, worst month
  chosen. The golden case is Ch. 18's §9.1 example (`tests/rtsExample.test.ts`):
  the wall end to end within 1% at 3 PM.
- Verified: typecheck, 156 tests, build.

## Phase 08b — done

- Routes: `POST /api/v1/profiles` (long CSV with run_id, gzip; `?format=zip`
  with summary.csv and errors.csv; `?components=1`), `GET /api/v1/schema`,
  `GET /api/v1/building-types`, `POST /api/v1/keys`, `GET /api/v1/usage`,
  `/mcp` (generate_profiles, list_building_types, get_input_schema).
- Keys in a SQLite Durable Object per key, 100/day, 429 with reset; 5 keys
  per IP per day. Fan-out over the SELF service binding with `RUN_TOKEN`.
- The API page at /developers: key panel with usage, a live request with a
  CSV preview, curl, MCP setup, tools, every run field, limits.
- Golden test browser = Worker, byte-identical (IP, SI, components).
- `npm run budget` and `.github/workflows/ci.yml`.
- Verified: typecheck, 290 tests, build; `wrangler dev`: DO and SELF bound
  and connected, a three-run batch fanned out (X-Run-Mode: fan-out) in
  1.5 s with one run reported missing its fields, the ZIP opens with
  `unzip`, MCP initialize / tools/list / tools/call from curl, the API page
  minted a key and ran a request, both themes and 390 px, no console or CSP
  errors.

## Before the API is deployed (owner)

- **`wrangler secret put RUN_TOKEN`** (any long random string): without it
  the runs execute in the request's own invocation — which, on the free
  plan, exceeds the CPU limit anyway.
- **Workers Paid** for the CPU (one run ~235 ms; free allows 10 ms). Owner
  decision, 16 Oct 2026: after first community feedback.
- **The Durable Object migration** runs on the first deploy; nothing to
  create by hand.

## Findings for the owner (phase 08b)

- **Keys live in a Durable Object, not KV**: the plan said hashed keys in KV
  plus a DO counter; one DO per key holds both, with no namespace to
  provision. Say if KV is wanted for another reason.
- **The plan's sample request is refused** for missing floor_to_floor,
  U-values and SHGC: no published defaults exist (rule 8). The API page's
  sample carries them. Envelope defaults by vintage (06c) would let it run.
- **A site by coordinates gets the degree-day zone**, not its county's
  (Chicago 4A vs Cook County 5A). The point-in-county lookup (open item)
  fixes it; a run can always name `climate_zone`.
- **The placeholder mark** is on the API page header.
- **The geocoder's first match is taken** for a site name in the API and
  reported in the CSV with the count of other matches; lat/lon choose.

## Phase 08 — done

- `engine/csv.ts`: the 8760 CSV, totals or with every load term; the
  header's Export menu and the phone bar download it.
- `io/share.ts`: the share link; opening one restores the building, place,
  weather choice and units, and says so. A weather file is asked for.
- `io/apiRun.ts`: "Copy this page as an API run" under the header's API.
- Phone: summary card, stepped input sheet, sticky Share / Export bar.
- Bristol city, Virginia: moisture A (owner's correction, in the extractor).
- Verified: typecheck, 262 tests, build; `wrangler dev` at 1440 and 390 px,
  both themes: both CSVs downloaded, the share link (525 characters)
  reopened the same tiles, the API run copied, no console or CSP errors.

## Findings for the owner (phase 08)

- **The placeholder mark** is in the phone header and the share link's page
  (the same page; no link-preview image is made).
- **A run is ~200 ms of CPU in Node** (the 8760 plus the design days, mostly
  the design days' τ fit and RTS). PLAN §8's budget is 8 ms for a run and
  its CSV on the free plan: the CPU decision is needed before 08b.
- **Phase 07's two missing items — done (owner, 16 Oct)**: the frequency
  chart's bins under the duration curve, and the year chart's drag-to-zoom
  (hourly at a month or less) and click-a-day panel, with a keyboard path.

## Phase 07 — done

- `src/charts/`: the year with its heat map, design days, typical days,
  load frequency with HRC sizing, monthly, and the summary table; Overview
  gathers them as the mockup does, each tab shows one. Hover tooltips, a
  hidden table per chart, PNG and SVG export.
- Chart palette re-stepped and validated (`--chart-*`, both themes); the
  Detailed layers are validated ordinal ramps.
- Exports carry the **placeholder mark** in their footer line.
- Verified: typecheck, 233 tests, build; `wrangler dev` at 1440 and 390 px,
  both themes, every export downloaded, no console or CSP errors.

## Findings for the owner (phase 07)

- **The placeholder mark is now in every chart export** (PNG and SVG footer).
- ~~The cooling design-day panel is empty~~ — it draws since 17 Oct.
- **Simultaneous load on the example is small** (518 h since 17 Oct, was 514; 8.5 tons): the HRC
  curve occupies the first ~6% of the hours axis. The axis stays the full
  8,760 h so the share of the year reads true.

## Phase 06 — done

- `model/project.ts`: the rail's `Project` (SI, nulls for anything not
  given) and `resolveProject` → a `BuildingInput` or the blocking list, with
  a source per field. `EXAMPLE_PROJECT` resolves to exactly the Boston
  office fixture (tested). An edited field drops its "example" chip.
- `model/climateZone.ts`: HDD18/CDD10 → the ASHRAE 169 thermal number; the
  moisture letter is the user's (no precipitation in any weather year).
- `engine/compute.ts` (run + design days + metrics) in a Web Worker
  (`engine/worker.ts`), 250 ms debounce, stale answers dropped.
- Rail: location (search, match, alternatives, lat/lon), type mix (1–5,
  sum 100, no repeats), geometry with the envelope breakdown, envelope and
  air (U or R, SHGC, F-factor, colours, mass, assemblies, airtightness,
  heat recovery), gains/DHW/setpoints per type with reset, weather
  (current, actual year, EPW/DDY drop). Eight headline tiles.
- "Try an example" runs on the bundled Boston 2024 year
  (`public/sample/`), with no network call.
- Units: `power`, `powerDensity` (W/ft²), `linearConductance`, `rValue`.
- Verified: typecheck, 215 tests, build; `wrangler dev` at 1440 and 390 px,
  both themes, no console or CSP errors. A worker run of the example takes
  156–233 ms (8760 plus design days, dev build of wrangler's runtime).

## Findings for the owner (phase 06)

- **A derived zone can miss the published one.** Boston 2024 has 2,930
  HDD18, which is zone 4; Boston is 5A by county. **Resolved (owner, 16
  Oct):** a US site now takes its county's published zone — PNNL-33270's
  2021 IECC designations (ASHRAE 169-2013), `data/climate-zones/` — looked
  up from the geocoder's county. Degree days stand in only where the
  county is not known (coordinates, an EPW, outside the US).
- **Default assumptions, chipped "default"** (owner, 16 Oct: good
  assumptions): mass Medium, airtightness Typical, no heat recovery, dark
  surfaces, DHW supply 60 °C (it shapes the daily mains scaling only).
- **Floor-to-floor and storeys have no default** (PLAN §4 says "largest
  type in mix"; no cited value per type). Required for now.
- **Vintage / code basis** is not on the rail: it has nothing to select
  until envelope defaults by vintage exist.
- **WWR per orientation** is in the engine but the rail takes one overall
  value.

## Phase 05 — done

- `buildTypicalYear` (ISO 15927-4 selection on tmygen's FS core),
  `fetchTypicalYear` in the browser over ten cached `/api/weather` years.
- Live, Boston, 2016–2025 through `wrangler dev`: 2.4 s cold, one year from
  cache in 0.1 s. Months chosen: Jan 2020, Feb 2022, Mar 2020, Apr 2021,
  May 2016, Jun 2018, Jul 2018, Aug 2022, Sep 2022, Oct 2020, Nov 2017,
  Dec 2020. Typical-year 99.6% −12.9 °C against the ten years' −14.4 °C;
  0.4% 33.9 against 33.3. Monthly means within 2.2 K of the ten-year means
  (January the furthest: FS matches the distribution, not the mean).
- Relay CPU per year cut from ~25 ms to ~7 ms warm.
- Verified: typecheck, 198 tests, build.

## Findings for the owner (phase 05)

- **tmygen is not ISO 15927-4**, and says so: it combines the FS scores by
  a weighted sum (Salehi 2024, "simulation-response-optimized" weights) and
  ships no weights; its tie-break is the standard deviation of daily wind
  among the top k; and its seam smoothing interpolates irradiance across
  the night. Used here: its FS distance and seam ramp only.
- **Confirmed (16 Oct, owner's option 1)**: from the standard's published
  preview — primary parameters dry bulb, solar radiation and humidity (RH,
  absolute humidity, vapour pressure or dew point all permitted), wind
  secondary, at least 10 years, and the CDFs Φ = K/(N+1), F = J/(n+1) (now
  used; tmygen's K/N replaced). From two papers implementing it (Libralato
  et al. 2019; Kalamees & Kurnitski 2006) — FS summed over days, a rank per
  parameter, ranks summed, three lowest to the monthly-mean wind test: as
  built. statflow reviewed and not adopted (does not run as published).
- **Still unconfirmed**: the 8 h seam length and which parameters are
  smoothed (the preview ends before that clause; the papers say only
  "linear interpolation"). Irradiance stays unsmoothed — interpolating it
  across a midnight seam would put sun in the night.
- **Free-plan CPU**: a cold relay request is ~28 ms of CPU, warm ~7 ms,
  against 10 ms. Options: pass Open-Meteo's bytes through untouched and
  parse in the browser (Worker CPU ≈ 0), or Workers Paid. Decide before
  08b, where the engine itself (35–100 ms per run in Node) is the larger
  problem.
- **Open-Meteo's free tier** weights a year of eight hourly variables as
  many calls; one ten-year build used up this sandbox's daily allowance.
  The edge cache shares each year across users, but a launch needs either
  fewer variables per call, a commercial key, or a second source.

## Phase 04 — done

- Units layer (both systems, every printed quantity; U ⇄ R tested both ways).
- Metrics for the tiles and summary table; HRC sizing by the largest
  rectangle; typical days (weekday/weekend × 12 months); design-day and
  typical-day stacks in Simple and Detailed form.
- Results tabs in the shell; the Learn tab live (method, 15 sources, scope
  and limitations — only there), with this building's numbers when a run
  exists. Footer link opens it. Other tabs wait for the charts (07).
- Generated CTS used by default through `CONSTRUCTION_BY_MASS`.
- Verified: typecheck, 190 tests, build; `wrangler dev` + Chromium at 1440
  and 390 px, both themes: Learn renders, no page scroll, no console errors.
- Decided here, for the owner to see: the load balance's heating side
  includes DHW (heat the plant delivers); cooling EFLH uses the coincident
  peak until RTS has its tables, and says so.

## CTS generated (owner, 15 Oct — before phase 04)

- Six representative assemblies (4 walls, 2 roofs) in
  `src/model/constructions.ts`; CTS by the harmonic layer-matrix method,
  tabulated in `src/engine/rts/generated/cts.ts`, labelled the tool's.
- Back-check: finite differences agree within 0.4 points at every hour (and
  the gap halves with the time step); closed-form single slab; every series
  sums to 1; the CTS centroid matches ISO 13786's lag to 0.01 h; mass lags
  and damps as it should (metal panel 0.6 h, brick on block 10.4 h).
- **RTF in (17 Oct 2026)**: Tables 19, 20 and 21 (2021 Fundamentals),
  transcribed into `src/engine/rts/ch18.ts`; all 42 columns sum to 100
  (`tests/ch18.test.ts`). **Wired the same day** (`rts/tables.ts`,
  `RTS_TABLES`) with the owner's choices — see "RTS choices" below.
- Ch. 18's CTS Tables 16 and 17 are not transcribed; the generated CTS
  stay in use. When they arrive, compare them with these for the nearest
  assembly.

## Findings for the owner (phase 03)

- **The 8760's heating peak is above the design day**: 1,483 kW against
  850 kW on the test office — the morning recovery from setback, which
  ASHRAE's steady state excludes. Shown as headline vs coincident (rule 5).
  A pickup allowance on the design day is a decision for the owner.
- **Fitted τ agrees with the published DDY**: Boston 2024 ERA5 gives July
  0.439/2.334 against the DDY's 0.463/2.248, August 0.460/2.273 against
  0.436/2.312.
- **Humidity on the cooling day is held at the design MCWB all day** — the
  monthly DDY days carry no wet-bulb range. Conservative in the morning.

## Findings for the owner (phase 02)

- **Stock check on the test office: far below.** Boston 2024, the fixture
  envelope: 9.6 kWh/m² heating against ComStock's 116–130 band for offices
  in 5A; cooling 47 against 114–130. ComStock's office loads include reheat
  and system effects an ideal-load zone model does not have (Thermal Network
  Studio needed a 3.1× loss multiplier to reach them). Flagged, not corrected
  (D3) — but the size of the gap will be the first thing a user sees.
- ~~Simultaneous load near zero~~ — owner, 15 Oct: outdoor air split between
  zones by floor share and conditioned at the coil, entering at 55 °F. Now
  514 h on the test office (was 5), mostly spring and autumn. The perimeter
  zone itself still never heats while the core cools: the interzone coupling
  (two films, 34 kW/K on the test office) evens them. Still the tool's
  choice; worth the owner's eye when the charts show it (phase 07).

## Open items — need the owner, not a guess

- **Confirm the degree-day zone thresholds** against ASHRAE 169's thermal
  criteria table (owner, 16 Oct: the definition is the standard's). Coded:
  zone 1 CDD10 > 5000, 2 > 3500, then by HDD18 ≤ 2000 / 3000 / 4000 / 5000 /
  7000 for 3–7, else 8 (`model/climateZone.ts`). Only zone 3's row was
  checked. Used only where the county is not known.
- **Point-in-county lookup** for coordinates and EPW sites: PNNL's
  shapefile carries the county polygons (`ClimateZones.shp`); today such a
  site falls back to degree days.

- ~~ASHRAE RTF tables~~ — Tables 19–21 supplied by the owner, 17 Oct.
- ~~Ch. 18 gain tables~~ — Tables 1, 2, 3, 11, 12, 14, 15 supplied 17 Oct,
  transcribed: Table 14 in `engine/rts/ch18.ts`, the rest in
  `model/ch18Gains.ts` (as printed, IP; SI by accessor), checked in
  `tests/ch18Gains.test.ts` (Table 1's sensible + latent = total on every
  row; 99 LPD rows counted on the page). None is wired to a default yet.
  Still needed: **Ch. 15 Tables 14A–14G** (interior shading's solar split)
  and **Ch. 15 Table 10** (SHGC(θ) and ⟨SHGC⟩_D by glazing type).
- **The Ch. 18 worked example is in (17 Oct)**: §9.1, Tables 26–33B and 35,
  `tests/fixtures/ch18Example.ts`, checked by `tests/rtsExample.test.ts`,
  printed by `npm run check:rts-example`. What it found:
  - **The method's arithmetic reproduces the page** on the page's own
    gains: CTS < 1 Btu/h every hour, RTS beam < 1, wall load within 2.4
    (the page prints whole Btu/h). Table 19/20's transcription matches its
    Table 31.
  - **A Handbook slip**: Tables 30 (lighting) and 35 (window diffuse +
    conduction) were run on the SOLAR RTS, where the text and Table 26 say
    nonsolar — on solar they match within 2.5 / 3.2 Btu/h, on nonsolar they
    sit 9 / 14 away. The engine follows the text (nonsolar).
  - **Sun position and clear sky match** (beam, horizontal diffuse, ground
    within 2%). The page's AST runs 1.6 min behind its own formula.
  - **Sky diffuse on a wall was the gap**: the 2017 chapter's Y ratio gave
    42.0 against the page's 27.5 Btu/h·ft² at 3 PM (wall load 11% high).
    **Fixed 17 Oct (owner: 2021 for everything)**: `solar.ts` takes
    E_d[AI·R_b + (1 − AI)(1 + cos Σ)/2] for the 8760 and the design days;
    the wall end to end is within 0.2% at 3 PM. The test office's 8760
    cooling moved 48.2 → 45.7 kWh/m² (re-pinned). sin β under R_b is held
    at 0.01745 (pvlib-python's `haydavies` floor).
  - **Sun at the half hour, kept (owner, 17 Oct: one convention for all
    calculations)**: hour i is evaluated at i + 0.5 h; the Handbook uses
    k:00. On the example wall that is 109 → 95 Btu/h at 3 PM, and the
    peak 180 (hour 18) → 175 (hour 19): about 3% lower, an hour later.
  - **Window SHGC**: the engine's 0.9 × SHGC is 0.441 against the page's
    SHGC(58.7°) = 0.400 — beam +11% at 3 PM until Ch. 15 Table 10 arrives.
- **RTS choices (owner, 17 Oct 2026), all in `rts/tables.ts`**: (1) ISO
  mass classes onto Ch. 18's three, very-light → light, very-heavy →
  heavy; (2) carpet by default (`TOOL_CHOICES.carpet`, chipped "default";
  no rail control yet); (3) % glass = window ÷ gross wall, interpolated
  between the 10/50/90 columns, held at the ends; (4) the core takes Table
  19's interior columns — roof, people, lights, equipment and outdoor air
  divide by floor share, walls, windows, sun and infiltration are the
  perimeter's; (5) lighting radiant 0.575, Table 3 linear pendant LED mid
  range; (6) equipment 0.30 (Table 14, office without fan); (7) people
  from Table 1 "Standing, light work; walking", 250/200 Btu/h for every
  type (replacing the gain sheets' sensible) and its radiant 58% (low air
  velocity); (8) Tables 2, 11, 12, 15 reference only in v1; (11) the
  engine follows the text (nonsolar RTS) where the example's tables slip.
- **Found on wiring it**: the test office's cooling design day is 376 tons
  (June, 15:00) against the 8760's coincident 466 tons at 08:00 on 8 July
  — the morning pull-down after the setback, as with heating. Both shown,
  labelled (rule 5).
- **Open from the RTS choices**: carpet for residential types (owner said
  "commercial"; residential takes carpet too until told otherwise); Table
  1's radiant % at low vs high air velocity (low taken); window radiant at
  SHGC exactly 0.5 (Table 14 says > 0.5 and < 0.5; 0.5 takes the < row).
- ~~DHW intensities by building type~~ — Thermal Network Studio's
  (ComStock/ResStock), owner 15 Oct.
- **Envelope U-values and SHGC by vintage / code basis** — no cited source in
  the suite. Proposal: the PNNL prototype scorecards workbook Heat Balance
  Studio imported from (envelope, infiltration and outdoor air by prototype,
  climate zone and 90.1 edition). Tests use a stated fixture until then.
- ~~Latent heat per person~~ — Ch. 18 Table 1, owner 17 Oct.
- **Ventilation rates per type** (62.1 Table 6.2.2.1) — the office line is
  applied to every type meanwhile, said so in its source.
- **Mass class by type** — no default yet; Thermal Network Studio's
  capacitance priors (100–250 kJ/K·m²) could map onto ISO classes.
- **Ch. 15 angular SHGC(θ) and SHGC_D** (Table 10) — meanwhile ISO
  13790's F_w = 0.9 in the 8760 and the design days (beam +11% on the
  example at 3 PM). Ch. 18 radiant fractions are in (17 Oct) for the RTS;
  the 8760 keeps ISO 13790's 50/50 internal split.
- **Wall and roof colour** default (sol-air α/h_o light 0.026, dark 0.052):
  the fixture uses dark.
- **Mass classes: ISO 13790 Table 12 has 80/110/165/260/370 kJ/K·m²**; the
  plan's 80/165/250 does not match its heavy class (260). The engine uses
  the standard's values.
- **Supermarket** borrows Standalone Retail gains (PNNL has no supermarket
  prototype).
- **ISO 15927-4** month-selection details for the typical year (phase 05).
- ~~The product mark~~ — option A, "the wave", owner 17 Oct 2026.
- **Repo name.** The hand-off names `thermal-demand-profile-studio`; the work
  lives in `patpease/Thermal-Demand-Profile` as instructed.
- ~~Accent equals cooling blue~~ — decided 15 Oct: a highlight never matches
  a chart colour. The accent is violet (#5B4A8B light, #B7A6E8 dark).

## Deferred (not v1, PLAN §12)

Process loads (v2) · **future weather, phase 09** (owner, 16 Oct 2026: v2):
the morphed-EPW path labelled with scenario and horizon (a dropped EPW
already runs, labelled by its own header) · built-in future-weather morph ·
per-type result columns ·
paid plan / batch cap 50 · R2-stored result links · commercial Open-Meteo
licence.
