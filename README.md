# Thermal Demand Profile Studio

**What will this building need from its plant, every hour of the year?**

Enter a location, a building type (or a mix of up to five) and a few geometry
numbers; get an 8760-hour heating, cooling and domestic hot water profile,
design-day and typical-day curves, load frequency with heat recovery chiller
sizing, and a CSV. In the browser, with nothing uploaded, and through a REST
API and an MCP server.

Part of [Pease Studio](https://peasestudio.com/). Will live at
`thermaldemand.peasestudio.com`. In development — see `BACKLOG.md`.

```bash
npm install
npm run dev              # http://localhost:5187
npm run typecheck && npm test && npm run build
npm run preview:worker   # http://localhost:8791, the real Worker
```

Weather © Open-Meteo (ERA5), CC BY 4.0. MIT licence.
