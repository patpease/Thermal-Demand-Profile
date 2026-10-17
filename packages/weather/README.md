# @peasestudio/weather

One weather year for the Pease Studio tools: EPW and DDY readers, the
Open-Meteo archive year and geocoder, psychrometrics, and design conditions
derived from the hours. Pure TypeScript — no fetch, no DOM — so it runs in the
browser, a Web Worker and a Cloudflare Worker alike.

Lives as an npm workspace in Thermal Demand Profile Studio until it settles;
the sibling tools move onto it after that (PLAN D10). The clock convention
(index i = the interval [i, i+1) in local standard time, instantaneous values
at its end) is in `src/year.ts`, and every consumer must keep it.

Weather from Open-Meteo is ERA5 reanalysis, CC BY 4.0: carry `ATTRIBUTION`.
MIT.
