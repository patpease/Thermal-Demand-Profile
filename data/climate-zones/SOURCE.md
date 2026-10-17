# County climate zones

`counties.csv` is the 2021 IECC county climate-zone designation — the zones
of ANSI/ASHRAE Standard 169-2013 — for every US county, as PNNL publishes it.

- **Report**: Antonopoulos, Gilbride, Margiotta and Kaltreider, *Guide to
  Determining Climate Zone by County: Building America and IECC 2021
  Updates*, PNNL-33270, Pacific Northwest National Laboratory, September
  2022. doi:10.2172/1893981. It supersedes the Building America *Guide to
  Determining Climate Regions by County* (PNNL-17211).
- **Data file**: `ClimateZoneDataFiles.zip`, from
  https://basc.pnnl.gov/guide-determining-climate-zone-county-data-files
  (retrieved 16 October 2026). A shapefile; only its attribute table
  (`ClimateZones.dbf`) is read. Columns used: `GEOID` (county FIPS),
  `Country` (the county's name, so labelled), `State`, `IECC21`,
  `Moisture21`. The 2015 columns are not carried.
- **Licence**: a US Department of Energy national-laboratory publication.

## What the extractor decided

`npm run climate-zones:extract -- path/to/ClimateZones.dbf` prints it:

- 79 rows with no 2021 zone (Puerto Rico's municipios) are dropped.
- Bristol, Virginia (51520) has no state name and no moisture letter. The
  state is taken from its FIPS prefix. The letter is the owner's
  correction, **A** (16 October 2026), applied by the extractor from
  `OWNER_CORRECTIONS` in `scripts/climate-zones/lib.ts` and printed on every
  run.
- Six names occur twice within a state (Virginia's independent cities beside
  counties of the same name; Baltimore; St. Louis). Each pair has the same
  zone, so the lookup by name is unambiguous in this edition.

Then `npm run import:climate-zones` writes `src/model/generated/countyZones.ts`.
