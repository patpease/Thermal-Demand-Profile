# PNNL 90.1-2019 prototype hot water — `pnnl-dhw.csv`

The commercial hot water default (owner, 17 Oct 2026). Written by
`npm run dhw:extract-pnnl` (`scripts/dhw/extract-pnnl.ts`, pure half
`scripts/dhw/lib.ts`); `npm run import:dhw` turns it into
`src/model/generated/dhwPnnl.ts`. Never edit either by hand.

## Source

U.S. DOE Building Energy Codes Program, **Prototype Building Models —
Commercial**, Table 1: ANSI/ASHRAE/IES Standard 90.1 Prototype Building Models,
models by PNNL (EnergyPlus 22.1.0). Edition: **ASHRAE 90.1-2019**.
<https://www.energycodes.gov/prototype-building-models>, retrieved 2026-10-17.

One package per prototype, each holding the EnergyPlus input (`.idf`) and its
published tabular output (`.table.htm`) for every climate city:

- <https://www.energycodes.gov/sites/default/files/2023-10/ASHRAE901_OfficeSmall_STD2019.zip>
- <https://www.energycodes.gov/sites/default/files/2023-10/ASHRAE901_OfficeMedium_STD2019.zip>
- <https://www.energycodes.gov/sites/default/files/2023-10/ASHRAE901_OfficeLarge_STD2019.zip>
- <https://www.energycodes.gov/sites/default/files/2023-10/ASHRAE901_RetailStandalone_STD2019.zip>
- <https://www.energycodes.gov/sites/default/files/2023-10/ASHRAE901_RetailStripmall_STD2019.zip>
- <https://www.energycodes.gov/sites/default/files/2023-10/ASHRAE901_RestaurantSitDown_STD2019.zip>
- <https://www.energycodes.gov/sites/default/files/2023-10/ASHRAE901_RestaurantFastFood_STD2019.zip>
- <https://www.energycodes.gov/sites/default/files/2023-10/ASHRAE901_SchoolPrimary_STD2019.zip>
- <https://www.energycodes.gov/sites/default/files/2023-10/ASHRAE901_SchoolSecondary_STD2019.zip>
- <https://www.energycodes.gov/sites/default/files/2023-10/ASHRAE901_Hospital_STD2019.zip>
- <https://www.energycodes.gov/sites/default/files/2023-10/ASHRAE901_OutPatientHealthCare_STD2019.zip>
- <https://www.energycodes.gov/sites/default/files/2023-10/ASHRAE901_HotelSmall_STD2019.zip>
- <https://www.energycodes.gov/sites/default/files/2023-10/ASHRAE901_HotelLarge_STD2019.zip>
- <https://www.energycodes.gov/sites/default/files/2023-10/ASHRAE901_Warehouse_STD2019.zip>

The packages are cached in `data/validation/cache/` (gitignored) and not
committed; this CSV is what was read from them.

## What was read

From each `ASHRAE901_<Prototype>_STD2019_<City>.table.htm`:

- **Zone**: the ASHRAE 169 zone PNNL names in its placeholder report title
  (`NAMEHOLDERMONTHLYSUMMARY CLIMATEZONE 5A`). The cities for 0A, 0B, 1B and
  5C (Ho Chi Minh, Dubai, New Delhi, Port Angeles) have no zone in this tool
  and are not read. Zone → city: 1A Miami, 2A Tampa, 2B Tucson, 3A Atlanta,
  3B El Paso, 3C San Diego, 4A New York, 4B Albuquerque, 4C Seattle,
  5A Buffalo, 5B Denver, 6A Rochester, 6B Great Falls, 7 International Falls,
  8 Fairbanks — checked against every file, and the extract stops if one
  disagrees.
- **Floor area**: Annual Building Utility Performance Summary → Building
  Area: *Total Building Area* (`total_area_m2`, the intensity's denominator,
  this tool's gross floor area) and *Net Conditioned Building Area*
  (`conditioned_area_m2`, recorded). They differ only for the Small Hotel.
- **Delivered hot water**: every `WaterHeaterReportMonthly_<heater>` table,
  *Water Heater Use Side Heat Transfer Energy [J]*, row *Annual Sum or
  Average*, summed over the building's service water heaters
  (`water_heaters` counts them) and taken positive (EnergyPlus reports it as
  heat leaving the tank). This is the heat delivered to the draws, before
  standby loss and burner efficiency — a thermal load, no efficiency assumed.

Service water heaters, by report name: `SWHSYS1 WATER HEATER` (the main
system), `SWH BOOSTER E WATER HEATER` (dishwasher booster: its own tank, fed
at 60 °C by a schedule, so it adds only the 60 → 82 °C lift and is not fed
by SWHSYS1 — no double count), `SWH LAUNDRY [G] WATER HEATER`,
`SWH SHOWER WATER HEATER`, and the strip mall's `GAS TANK1`–`GAS TANK7` (one
per store).

**Left out**: the Hospital's `DUMMY WATER HEATER` (15 of its 19 cities). Its
`.idf` places it between the chiller heat-recovery loop (source side) and the
HeatSys1 boiler hot water loop (use side): space heating water, not service
water. Its total demand heat transfer is ≈ 0 — it adds no heat — while its use
side reports ~3 TJ a year; summing it would have put the hospital at
~50 kWh/m²·yr instead of ~11.

## How the tool combines it

Type → prototype(s) (`TYPE_PROTOTYPES`, `scripts/dhw/lib.ts`):

| Tool type | PNNL prototype(s) |
|---|---|
| office-small | OfficeSmall |
| office-large | OfficeMedium + OfficeLarge |
| retail-standalone | RetailStandalone |
| retail-stripmall | RetailStripmall |
| restaurant | RestaurantSitDown + RestaurantFastFood |
| school-primary | SchoolPrimary |
| school-secondary | SchoolSecondary |
| hospital | Hospital |
| outpatient | OutPatientHealthCare |
| hotel | HotelSmall + HotelLarge |
| warehouse | Warehouse |

Two prototypes are combined **floor-area-weighted**: Σ delivered kWh ÷ Σ total
building area, as one building of both. The larger prototype dominates
(office-large is 90% Large Office by area). The supermarket has no PNNL
prototype and keeps ComStock; the residential types keep ResStock. A cell
missing from PNNL's files would fall back to ComStock, named in the source
line; with this release none does.

Every value is on PNNL's TMY3 year for the city, as PNNL simulated it.
