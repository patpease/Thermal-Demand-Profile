# Thermal Demand Profile Studio

**What will this building need from its plant, every hour of the year?**

Enter a location, a building type (or a mix of up to five) and a few geometry
numbers. Get an hourly heating, cooling and domestic hot water profile for the
year, design days, typical days, heat recovery chiller sizing, and a CSV.

**Open the tool: [thermaldemand.peasestudio.com](https://thermaldemand.peasestudio.com/)** (beta)

Part of [Pease Studio](https://peasestudio.com/): free, lightweight tools for
building performance. The page runs in your browser. No account, no upload,
nothing kept.

![Thermal Demand Profile Studio on its Boston office example. Inputs are on the left, each marked with where its value came from. Tiles give the peaks, annual energy and suggested heat recovery chiller, above a chart of daily peak heating and cooling and a heat map of every hour in the year.](docs/screenshots/overview.png)

## What it does

- **An hourly year.** Heating, cooling and hot water for 8,760 hours, from a
  five-zone ISO 13790 model: a core and a perimeter zone on each face. Every hour
  is a sum of named parts.
- **Design days.** ASHRAE steady-state heating at the 99.6% condition, and Radiant
  Time Series cooling. These are the headline peaks.
- **Typical days, load frequency and monthly totals**, with simultaneous heating
  and cooling counted and a heat recovery chiller sized against it.
- **Weather, built or brought.** A typical year built from ten years of hourly
  data, one actual year, or your own `.epw` and `.ddy`.
- **Sourced defaults.** Each default is marked with where it came from. A value
  with no source is left for you to enter.
- **CSV, share links, and PNG and SVG** of the charts.

![Typical days by month: twelve small charts, one per month, showing the average weekday's heating and cooling hour by hour on one shared scale.](docs/screenshots/typical-days.png)

It gives an early look at a building's annual demand without a full energy model.
The method, its sources and its limitations are on the tool's Learn panel.

## API and MCP

The same engine runs behind a REST API and an MCP server, and a test holds the
page's CSV and the API's CSV to the same bytes.

| | |
|---|---|
| `POST /api/v1/profiles` | run one or more buildings, get CSV |
| `GET /api/v1/schema` | the request schema |
| `GET /api/v1/building-types` | the 15 types and their cited defaults |
| `POST /mcp` | the MCP server, with a `generate_profiles` tool |

Runs need a free key, limited to 100 requests a day. Get one, with the full field
list, on the [developer page](https://thermaldemand.peasestudio.com/developers).
**Copy this page as an API run** turns what is on screen into a request.

## Layout

```
packages/weather/  EPW, DDY, typical-year building and place search
src/model/         inputs, defaults, the 15 building types, units
src/engine/        the hourly model, design days (rts/), metrics and CSV
src/climate/       the weather relay
src/charts/        hand-drawn SVG charts and their export
src/api/           request parsing, schema, batch runs, keys and MCP
src/io/            share link and "copy as API run"
src/education/     the Learn panel
src/config/        branding, and every sentence the tool says (copy.ts)
src/ui/            the page
worker/            the Cloudflare Worker: relay, API and MCP
data/              building stock, hot water and climate zone sources
scripts/           importers, generators, experiments and validation
docs/              deploying, design system, experiments, validation, mockups
tests/             the suite
```

## Getting started

You need Node 22.

```bash
npm install
npm run dev              # http://localhost:5187
npm test
npm run build
npm run preview:worker   # the real Worker, with the API, on :8791
```

[CLAUDE.md](CLAUDE.md) is the orientation to the code, [PLAN.md](PLAN.md) is the
specification and [BACKLOG.md](BACKLOG.md) is what is done and what is open.
[docs/deploying.md](docs/deploying.md) covers hosting.

## Contributing

Bug reports, corrections to the engineering, and pull requests are welcome.

- **Report a problem or suggest something** by opening an
  [issue](https://github.com/patpease/Thermal-Demand-Profile/issues). For a number that looks
  wrong, include the inputs, the unit system and the value you expected with its
  source. A share link carries all the inputs except a dropped weather file.
- **Before a large change**, open an issue first so the approach can be agreed.
- **To send a change**, fork the repository, branch from `main`, and open a pull
  request that says what changed and why. Run the checks first:

  ```bash
  npm run typecheck && npm test && npm run build
  ```

- **For anything visible**, look at it in the browser in both themes, in IP and
  SI, and at phone width. A green suite does not prove the page works.
- **Do not edit generated files** (anything under a `generated/` folder). Edit the
  source, run its script and commit both.
- **Cite every default.** If a value has no source, leave it for the user to enter
  and say so in the issue.
- **Try a change of method as an experiment first**, in `scripts/experiments/`,
  with its report in `docs/experiments/`.


Contributions are accepted under the project's [MIT licence](LICENSE).

## Credits and licence

Weather © [Open-Meteo](https://open-meteo.com/) (ERA5), CC BY 4.0. Building stock
data from ComStock™ and ResStock™ (NLR, U.S. DOE). Hot water, schedules and
climate zones from PNNL. The full list, with citations, is on the Learn panel.

[MIT](LICENSE). Bundled packages are listed in
[THIRD-PARTY-NOTICES.md](THIRD-PARTY-NOTICES.md).
