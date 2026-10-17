# Thermal Demand Profile Studio — plan (v1, settled 14 Oct 2026)

Source of truth: the living plan doc at https://claude.ai/code/artifact/24b2441c-f2b8-4e8f-a3b0-092cf518162d
(this file is a cleaned copy with every decision folded in). Mockups: https://claude.ai/artifact/UVuBi3CBYeequ5s3H7Zsdv

## 1. Pitch and scope

**What will this building need from its plant, every hour of the year?** Enter a location, a building type (or a mix) and a few geometry numbers; get an 8760-hour heating, cooling and domestic hot water (DHW) profile, design-day and typical-day curves, load frequency with heat recovery chiller (HRC) sizing, and a CSV — in seconds, in the browser. The same engine answers through a REST API and an MCP server.

- Name: **Thermal Demand Profile Studio**, at `thermaldemand.peasestudio.com`.
- Fifth Pease Studio tool, after Psychrometric Studio, ZEEL, Heat Balance Studio and Thermal Network Studio. MIT licence.
- Audience: energy engineers, energy modelers, MEP engineers. The UI can be technical.
- **Is:** an early-stage, physically based load shape for plant sizing conversations, heat pump / TES screening, HRC screening, and a seed for later energy models.
- **Is not:** a zone-level ASHRAE load calc, an energy model, or a compliance tool. Thermal loads only — never fuel or electricity.
- **Scope and limitations live only on the Learn tab.** Not in the header, footer, chart exports or CSV. Keep the page clean with little text.
- Proof of concept, non-commercial, free Cloudflare plan. Commercialise after feedback.

## 2. What carries over (copy, don't share a package — except weather, see D10)

| Piece | From | What changes |
|---|---|---|
| 1R1C hourly model (implicit Euler, setpoint band, 14-day warm-up) | thermal-network-studio `src/loads/model.ts` | Becomes two-zone ISO 13790 5R1C; conductance from user geometry, not a per-m² prior |
| 15 archetypes + ComStock 2025 R3 / ResStock 2025 R1 calibration per climate zone | thermal-network-studio `src/loads/archetypes.ts`, `src/loads/generated/calibration.ts` | Calibration becomes a defaults source and a visible "stock check", never a hidden multiplier on user inputs |
| Schedule families, DHW profiles | thermal-network-studio `src/loads/schedules.ts` | Exposed and editable |
| Gain densities with cited sources (PNNL, ASHRAE) | heat-balance-studio `docs/gain-data/`, `src/model/gainPresets.ts` | Same rule: a number badged with a standard is cited |
| Five-surface envelope, U ⇄ R field, units layer | heat-balance-studio `src/engine/ua.ts`, `src/model/units.ts` | Areas derived from GFA, storeys, WWR, form factor |
| Open-Meteo year fetch (TZ fix, Feb 29 drop), geocoder with alternatives | thermal-network-studio `src/relay/relay.ts`, heat-balance-studio `src/climate/` | Adds 10-yr TMY, actual-year picker, future-file path |
| EPW / DDY parsing in browser | heat-balance-studio `src/climate/epw.ts`, `ddy.ts`, `weatherFile.ts` | Restore RH, DNI, DHI (latent + solar need them) |
| Worker-as-adapter, CSP, wrangler quiet-failure settings, tokens, phone rules | both repos' `CLAUDE.md`, `wrangler.jsonc`, `src/ui/tokens.css`, `docs/design-system.md` | New hostname |

## 3. Decisions

| # | Decision | Detail |
|---|---|---|
| D1 | RTS design days + two-zone 5R1C 8760, with components | Perimeter: envelope, solar, its share of gains. Core: rest of gains + ventilation. Coupling conductance between. Core cooling while perimeter heats = simultaneous load. Every hour reports every term separately (Heat Balance rule 4). |
| D2 | Sensible + latent in v1 | Latent from ventilation, infiltration, people via humidity ratio. RH carried through the weather layer. |
| D3 | Geometry drives UA; calibration checks it | Stock check shown as a band, flagged not corrected. |
| D4 | 8760 in a Web Worker in the browser | Sub-second re-run on input change. |
| D5 | Canonical SI, IP at display edge | One unit system on screen at a time. Default IP. CSV header names units. |
| D6 | Weather ladder | Default "current" = Open-Meteo 10-year composite TMY. Historic = user EPW. Actual year = Open-Meteo archive. Future = user-supplied morphed EPW only (no built-in morph). |
| D7 | US first, world-ready | Non-US sites get archetype priors without the stock check. |
| D8 | Nothing uploaded, nothing kept (browser) | EPW parsed client-side; share link encodes inputs only. |
| D9 | Cloudflare Worker, not Pages | Sibling wrangler settings; serves static assets, weather relay, API and MCP. |
| D10 | Extract `@peasestudio/weather` | Heat Balance BACKLOG rule ("revisit a shared package at the fourth EPW consumer") triggers. EPW, DDY, Open-Meteo year, TMY build, geocoder. |
| D11 | Hand-drawn SVG charts, no chart library | Matches Heat Balance. |
| D12 | MIT | |
| D13 | API + MCP in v1 | 10 runs/request on free plan (50 on Paid, no code change). CSV only back. Same engine module in browser and Worker. |
| D14 | Mixed use by % of GFA | Up to 5 types summing to 100%. One envelope; gains, schedules, ventilation, setpoints, DHW area-weighted. Stock check = weighted band. |
| D15 | DHW in v1; process loads in v2 | DHW own column, never folded into space heating. Process cooling shown as an empty placeholder until v2. |
| D16 | Form factor on GFA | Form factor = thermal envelope area ÷ GFA (EMU Passive definition, https://emupassive.com/building-form-factor/, with GFA instead of net treated area). Replaces wall-to-floor ratio and net floor area as inputs. |

## 4. Inputs

| Group | Input | Default | Tier |
|---|---|---|---|
| Location | City search or lat/lon; show the match and alternatives (never silently take the first geocoder hit) | — | Required |
| Location | ASHRAE 169 climate zone | Derived | Shown |
| Building | Type mix: 1–5 of 15 types, % of GFA, sum 100% | Single type 100% | Required |
| Building | Vintage / code basis (pre-1950, 1950–79, 1980–99, 2000+, 90.1-2019, user) | Archetype | Basic |
| Geometry | Gross floor area | — | Required |
| Geometry | Storeys, floor-to-floor | Largest type in mix | Basic |
| Geometry | WWR overall or per orientation | Weighted by mix | Required |
| Geometry | Form factor | From storeys + square plan | Required |
| Envelope | U wall/window/roof/ground; SHGC | Vintage | Advanced |
| Air | Infiltration, ventilation rate, heat recovery effectiveness | Archetype / 62.1 | Advanced |
| Gains | People, lighting, equipment densities + schedules | PNNL, cited | Advanced |
| DHW | Annual intensity, supply temp, draw profile | Thermal Network, by type | Advanced |
| Control | Setpoints, setbacks, hours | Archetype | Advanced |
| Weather | Source | Current | Basic |
| Display | IP / SI | IP | Toggle |

Areas: envelope = form factor × GFA; roof = ground floor = GFA ÷ storeys; wall (incl. windows) = envelope − roof − ground; window = WWR × wall. Warn when implied wall area is below a square plan's minimum; show the value against EMU Passive's ~3 compact mark (small buildings; large ones land well under 1).

## 5. Calculation method

RTS is right for design days and wrong for the 8760 (ASHRAE: "should not be used for annual energy simulations"). Two calculations, one input set, shared solar geometry, SHGC, U-values, schedules and radiant fractions.

**Design days (ASHRAE Fundamentals Ch. 18)**
1. Heating: steady state at 99.6% dry bulb. Envelope U·A·ΔT, slab-edge F-factor for ground, infiltration + ventilation. No solar or internal gain credit.
2. Cooling by RTS for the 0.4% day of each month May–Oct; report the highest.
   - Solar: ASHRAE clear-sky beam + diffuse per orientation; beam × SHGC(θ) × IAC; diffuse × SHGC_D × IAC_D. taub/taud from a dropped DDY; otherwise fitted to the clearest days of the weather year and flagged "derived".
   - Walls/roof: sol-air temperature, U·A·(t_e − t_rc), delayed by CTS (light/medium/heavy).
   - People, lighting, equipment from schedules.
   - Radiant/convective split; convective counts in its hour, radiant spread by RTF (solar series for beam through unshaded glass, nonsolar for the rest). **CTS and RTF = ASHRAE Fundamentals Ch. 18 representative tables, cited on the Learn tab.**
   - Infiltration/OA all convective: 1.08·cfm·ΔT and 4840·cfm·ΔW (IP), plus people latent.
   - Q_θ = Σ q_conv,i,θ + Σ_{j=0..23} r_j · q_rad,θ−j

**8760 (two-zone ISO 13790 / ISO 52016-1 5R1C)**
1. Each zone: air, surface, mass nodes. Convective gains → air; radiant → surface and mass (hourly analogue of RTS radiant delay).
2. Conductance: Σ U·A (ground vs monthly ground temp, Heat Balance resolver); infiltration and OA × ρc_p × (1 − HR effectiveness), OA occupied only. Mass 80/165/250 kJ/K per m² floor — the same class that picks the RTS series.
3. Solar: same sun-position + SHGC(θ) code as RTS, from file DNI/DHI; Erbs split when only GHI.
4. Internal gains: densities × schedules, weekday/weekend/holiday, same radiant fractions as RTS.
5. Ideal loads: zero while air floats in the band, exactly enough to hold the nearer setpoint otherwise. Heating and cooling never netted.
6. Latent: hourly ventilation/infiltration/people vs 50% RH indoor.
7. Component attribution: each hour split pro rata so stacked charts and CSV component columns sum to totals.
8. Stock check vs ComStock/ResStock band for archetype mix + climate zone; flagged, not corrected.

**DHW:** hourly = annual intensity × daily draw profile, scaled monthly by (supply − mains) ÷ annual mean of that difference; mains from weather-year air temps (ASHRAE/DOE method).

**Mixed use:** weighted blend, one envelope, one result; no per-type columns in v1.

**Learn tab:** both methods with this building's own numbers — UA table, RTS component table at peak hour, radiant/convective split, 8760 peaks vs design-day peaks and why they differ — plus citations and the scope/limitations.

**Validation:** reproduce the Fundamentals Ch. 18 RTS worked example within 1%; 5R1C on a repeated design day within 10% of RTS peak; annual totals inside the stock-check band; EnergyPlus DOE prototype spot checks in two climates.

## 6. Weather ladder

One `WeatherYear` shape: 8760 × dry bulb, RH, GHI, DNI, DHI, wind, first weekday. Every result labelled with its source.

| Option | What | Source |
|---|---|---|
| Current (default) | Typical year from last 10 years, ISO 15927-4 month selection | Open-Meteo archive (ERA5) via relay, edge-cached |
| Historic | TMY3/TMYx | User-dropped EPW |
| Actual year | 1940–last year | Open-Meteo archive |
| Future | 2050/2080 morphed | User-dropped morphed EPW, labelled with scenario + horizon |
| Upload | Any EPW | Browser only |

Design days: 99.6% / 0.4% from the same file, or a DDY (DDY wins for level and supplies taub/taud). Typical days: hour-of-day mean per month, weekday and weekend separately.

## 7. Outputs

| Output | Shows | Interaction |
|---|---|---|
| Design days | 24-h heating (ASHRAE) and cooling (RTS, worst month), DHW as own line | **Simple / Detailed toggle** (as in Heat Balance Studio): Simple = heating, cooling, DHW totals; Detailed = every component stacked (conduction by surface, solar, people, lighting, equipment, infiltration, OA, latent). Hover an hour. |
| Typical days | 12 months × 24 h, heating/cooling/DHW lines | Weekday/weekend; Simple/Detailed; small multiples on desktop |
| Load frequency · HRC sizing | Bins + duration curve for heating, cooling, simultaneous. Simultaneous view: for each candidate HRC capacity C — hours at full capacity (sim ≥ C), equivalent full-load hours (Σmin(sim,C)/C), heat recovered Σmin(sim,C). **Suggested size = capacity where C × full-load hours is largest (largest rectangle under the simultaneous load duration curve).** | Heating/cooling/simultaneous; capacity slider |
| Year | 8760 heating (down) / cooling (up), simultaneous highlighted, 365×24 heat map | Drag zoom; click a day |
| Monthly | Heating and cooling energy by month | — |
| Summary table | Metrics below | Copy as text |

**Headline tiles (in this order):** Peak heating (design-day value; subline "coincident 8760: X"), Peak cooling (tons, design day; subline coincident), Annual heating (MMBtu; kBtu/ft²·yr), Annual cooling (MMBtu; kBtu/ft²·yr), Domestic hot water (one peak for the year; annual in subline), Process cooling ("—", coming in v2), Simultaneous (hours; MMBtu/yr overlap), Suggested HRC (tons; hours at full capacity). **No balance-point temperature anywhere in this tool.**

**Summary table rows:** Design-day peak (the sizing peak) · Coincident peak (highest 8760 hour, with dates) · Peak intensity (Btu/h·ft², ft²/ton) · Annual load (with kBtu/ft²) · Hours with load · Full-load equivalent hours · Simultaneous · Domestic hot water peak (**heating column only, cooling blank**, annual in note) · Process cooling (blank, v2) · Suggested HRC · Load balance index · Stock check.

**CSV:** one row per hour, units in header names, `#` comment lines with tool/engine version, inputs and weather source. No scope text.
```
# Thermal Demand Profile Studio v1 | engine 1.0.0 | Office 80% / Retail 15% / Restaurant 5% | Boston MA | Current (Open-Meteo 2016-2025) | IP
hour,timestamp,dry_bulb_F,rh_pct,heating_kbtuh,cooling_sensible_kbtuh,cooling_latent_kbtuh,cooling_total_kbtuh,dhw_kbtuh,simultaneous_kbtuh,occupied
```
Optional components export adds one column per load term. Chart PNG/SVG exports carry only a small weather-source caption.

## 8. API and MCP (v1)

| Route | Does | Returns |
|---|---|---|
| `POST /api/v1/profiles` | 1–10 runs | `text/csv` gzip, one long table with `run_id`; `?format=zip` one CSV per run + `errors.csv` |
| `GET /api/v1/schema` | JSON Schema of one run with defaults | JSON |
| `GET /api/v1/building-types` | 15 types + defaults | JSON |
| `/mcp` | Remote MCP (Streamable HTTP, stateless): `generate_profiles`, `list_building_types`, `get_input_schema` | `generate_profiles` returns the CSV **inline as a `text/csv` resource** + short per-run summary. Nothing stored. May break agents at large sizes — accepted for the PoC. |

Request body:
```json
{"units":"IP","weather":"current","runs":[
  {"id":"bos-office","site":"Boston, MA","mix":{"office-large":80,"retail-standalone":15,"restaurant":5},"gfa":250000,"storeys":12,"wwr":0.40,"form_factor":0.62},
  {"id":"chi-hotel","lat":41.88,"lon":-87.63,"mix":{"hotel":100},"gfa":180000,"wwr":0.30,"form_factor":0.55,"weather":{"year":2024}}]}
```

**Free-plan design (10 ms CPU per invocation, 50 subrequests, 100k requests/day):**
- A timed stand-in run measured ~4–6 ms compute + 3–9 ms CSV formatting, so **one run per invocation**: the request handler fetches weather (once per distinct site, parallel, edge-cached), then calls itself once per run via a **service binding**; each run gets its own 10 ms; the handler only concatenates.
- Format CSV fast (fixed precision via integer math, array join, no `toFixed` in hot loops). **CI fails if one run + its CSV exceeds 8 ms on the production build.**
- 10 runs + ≤10 weather fetches < 50 subrequests. Cap moves to 50 on Workers Paid with no code change (config value).
- **Keys:** free, one click on the API page, shown once, stored hashed in KV. **100 requests per key per day**, counted in a SQLite-backed Durable Object per key; over limit → 429 with reset time (00:00 UTC).
- A failed run (bad site, mix ≠ 100%) is skipped and reported (`errors.csv` or `#` line); the batch still returns.
- A batch may carry one EPW (multipart), read in memory, never stored.
- Golden test: browser engine and Worker engine produce byte-identical CSV for the same inputs.
- Weather licence: Open-Meteo free tier is non-commercial; fine for the PoC. **Task for the commercial phase** — do not act now.

## 9. Interface

- **Desktop (≥1100 px):** 360 px input rail (Location, Building/type mix, Geometry, Envelope & air, Gains/DHW/schedules, Weather) with collapsible groups and a "defaults" count per group; right pane = tile strip, then tabs Overview · Year · Design days · Typical days · Frequency · Monthly · Table · Learn. Header: IP/SI, theme, Share link, API, Export 8760 CSV. Footer: "Learn: method, scope and limitations" link + Open-Meteo attribution only.
- **Phone (<640 px):** results first; 2-column tiles; pill tabs; inputs in a bottom sheet (stepped groups, 44 px targets, 16 px fields); sticky Share / Export CSV bar; `touch-action: pan-y` on scrubbable charts.
- **API page:** sample curl + batch JSON, CSV response preview, MCP setup + tool list, key panel (requests today / 100, reset time). "Copy this page as a run" button on the main page feeds it.
- Every default carries a source chip. Hovering an hour shows the component split.

## 10. Architecture

```
Browser (nothing uploaded)                 Cloudflare Worker (thermaldemand.peasestudio.com)
 UI (React) ──► Engine (Web Worker)         API + MCP routes (keys, 100/day, ≤10 runs)
   │              ▲                              │ service binding, one invocation per run
   ▼              │                              ▼
 Exports     @peasestudio/weather ◄──────── Engine (same module, byte-identical CSV)
 (CSV, PNG/SVG,   (EPW/DDY/TMY)               Weather relay: /api/geocode, /api/weather, /api/typical
  share link)                                    │ host-pinned, edge-cached
                                                 ▼
                                             Open-Meteo (ERA5 archive, geocoding) CC BY 4.0
```
Browser `connect-src 'self'` only. With the relay down, the bundled sample year and dropped files still work. Server stores nothing except hashed keys and daily counts.

## 11. Phases (track in `BACKLOG.md`, engine and tests before UI, live calls last)

00 Scaffold — Vite + React 19 + TS, vitest, wrangler (three quiet-failure settings), tokens, mark, CSP without `unsafe-inline`.
01 Weather package — `@peasestudio/weather`; restore RH/DNI/DHI.
02 Engine — geometry → five surfaces → UA; two-zone 5R1C with components; DHW; type-mix blend; golden case vs Thermal Network archetypes.
03 RTS design days — clear sky, CTS, RTF (Handbook tables), ASHRAE heating, latent; golden case = Fundamentals Ch. 18 RTS example.
04 Design and typical days — Simple/Detailed toggle, monthly typical days, metrics, Learn tab with scope and limitations.
05 Current-weather TMY — 10-year composite, edge-cached.
06 Input rail — all groups, type mix editor, defaults with source chips, IP/SI.
07 Charts — year + heat map, design, typical, frequency + HRC sizing, monthly; PNG/SVG export.
08 CSV, share link, phone layout, "copy as API run" button.
08b API and MCP — engine in Worker, service-binding fan-out, routes, keys + Durable Object counter, `/mcp`, CPU-budget CI test, browser = Worker golden test.
09 Future weather — morphed EPW path, labelled.
10 Validation and launch — EnergyPlus spot checks, custom domain.

## 12. Deferred (not v1)
Process loads (v2) · built-in future-weather morph · per-type result columns · paid plan / batch cap 50 · R2-stored result links · commercial Open-Meteo licence.
