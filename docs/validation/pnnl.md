# PNNL prototype check

Generated 2026-10-18 by `npm run validate:pnnl`. A back-end check: not part of the app, the Worker or `npm test`. **The gap is recorded, not tuned to** (PLAN §5 validation; owner, 17 Oct 2026: published PNNL results, option (b), no EnergyPlus run here).

Edition: ANSI/ASHRAE/IES Standard 90.1-2019 prototypes (PNNL, EnergyPlus, Version 22.1.0-ed759b17ee). Retrieved 2026-10-17.

## Sources

- Prototype Building Models — Commercial, Table 1: ANSI/ASHRAE/IES Standard 90.1 Prototype Building Models (U.S. DOE Building Energy Codes Program; models by PNNL, EnergyPlus 22.1.0). <https://www.energycodes.gov/prototype-building-models>
- ASHRAE901_OfficeMedium_STD2019.zip — the .idf inputs and .table.htm outputs for every climate city. <https://www.energycodes.gov/sites/default/files/2023-10/ASHRAE901_OfficeMedium_STD2019.zip>
- ASHRAE901_RetailStandalone_STD2019.zip — the .idf inputs and .table.htm outputs for every climate city. <https://www.energycodes.gov/sites/default/files/2023-10/ASHRAE901_RetailStandalone_STD2019.zip>
- Table 4: TMY3 Weather Files (the EPWs the prototypes were simulated on). <https://www.energycodes.gov/sites/default/files/2023-10/ASHRAE901_epw.zip>
  - Buffalo: `USA_NY_Buffalo.Niagara.Intl.AP.725280_TMY3.epw`
  - Atlanta: `USA_GA_Atlanta-Hartsfield.Jackson.Intl.AP.722190_TMY3.epw`
  - Tucson: `USA_AZ_Tucson-Davis-Monthan.AFB.722745_TMY3.epw`
- PNNL_Prototype_Scorecards.xlsx (input summary; carried in every package, not read by this check). <https://www.energycodes.gov/sites/default/files/2023-10/PNNL_Prototype_Scorecards.xlsx>

Every PNNL number below is read from those files by `scripts/validate/pnnl-lib.ts`; the table each came from is named where it is used.

## Annual loads, kWh/m²·yr

PNNL **delivered** = heat moved by every heating coil, total (sensible + latent) by every cooling coil (CoilReportMonthly), and the water heater's use side (WaterHeaterReportMonthly). PNNL **fuel × eff** = end-use energy (Annual Building Utility Performance Summary) × the nominal efficiency in PNNL's Equipment Summary (below). **Tool** = this tool's 8760 on the same TMY3 year with the prototype's geometry, envelope, infiltration and published gains; **tool (type defaults)** keeps the prototype's geometry and envelope but the tool's own gains and outdoor air for the type. Ratio = tool ÷ PNNL delivered; gap = tool − PNNL delivered.

| Case | End use | PNNL delivered | PNNL fuel × eff | Tool | Ratio | Gap | Ratio to fuel × eff | Tool (type defaults) | Ratio |
|---|---|--:|--:|--:|--:|--:|--:|--:|--:|
| Medium office, Buffalo (5A) | Heating | 26.2 | 26.2 | 20.4 | 0.78 | -5.8 | 0.78 | 24.6 | 0.94 |
| Medium office, Buffalo (5A) | Cooling | 30.6 | 25.4 | 43.2 | 1.41 | +12.6 | 1.70 | 34.8 | 1.14 |
| Medium office, Buffalo (5A) | DHW | 2.9 | 6.1 | 2.7 | 0.91 | -0.3 | 0.44 | 2.7 | 0.91 |
| Medium office, Atlanta (3A) | Heating | 7.3 | 7.3 | 5.6 | 0.77 | -1.7 | 0.77 | 7.1 | 0.97 |
| Medium office, Atlanta (3A) | Cooling | 69.8 | 60.3 | 76.4 | 1.10 | +6.7 | 1.27 | 65.1 | 0.93 |
| Medium office, Atlanta (3A) | DHW | 2.5 | 5.6 | 2.3 | 0.91 | -0.2 | 0.40 | 2.3 | 0.91 |
| Medium office, Tucson (2B) | Heating | 0.7 | 0.7 | 0.7 | 0.94 | -0.0 | 0.94 | 0.8 | 1.18 |
| Medium office, Tucson (2B) | Cooling | 85.9 | 83.5 | 102.3 | 1.19 | +16.4 | 1.22 | 88.9 | 1.04 |
| Medium office, Tucson (2B) | DHW | 2.1 | 5.3 | 2.0 | 0.91 | -0.2 | 0.37 | 2.0 | 0.91 |
| Stand-alone retail, Buffalo (5A) | Heating | 65.6 | 65.6 | 84.7 | 1.29 | +19.1 | 1.29 | 56.9 | 0.87 |
| Stand-alone retail, Buffalo (5A) | Cooling | 34.1 | 31.5 | 47.2 | 1.38 | +13.1 | 1.50 | 42.5 | 1.24 |
| Stand-alone retail, Buffalo (5A) | DHW | 3.2 | 9.6 | 3.2 | 1.00 | -0.0 | 0.33 | 3.2 | 1.00 |
| Stand-alone retail, Atlanta (3A) | Heating | 19.1 | 19.1 | 29.2 | 1.53 | +10.2 | 1.53 | 18.6 | 0.98 |
| Stand-alone retail, Atlanta (3A) | Cooling | 89.0 | 83.0 | 125.0 | 1.41 | +36.1 | 1.51 | 105.0 | 1.18 |
| Stand-alone retail, Atlanta (3A) | DHW | 2.7 | 9.1 | 2.7 | 1.00 | +0.0 | 0.29 | 2.7 | 1.00 |
| Stand-alone retail, Tucson (2B) | Heating | 1.1 | 1.1 | 6.8 | 6.09 | +5.7 | 6.09 | 4.0 | 3.57 |
| Stand-alone retail, Tucson (2B) | Cooling | 114.9 | 120.0 | 142.6 | 1.24 | +27.7 | 1.19 | 127.3 | 1.11 |
| Stand-alone retail, Tucson (2B) | DHW | 2.3 | 8.7 | 2.3 | 1.00 | -0.0 | 0.27 | 2.3 | 1.00 |

Cooling's sensible part, kWh/m²·yr (PNNL: coil sensible; tool: 8760 sensible):

| Case | PNNL | Tool | Ratio |
|---|--:|--:|--:|
| Medium office, Buffalo | 23.1 | 38.9 | 1.68 |
| Medium office, Atlanta | 50.2 | 63.5 | 1.26 |
| Medium office, Tucson | 82.4 | 99.9 | 1.21 |
| Stand-alone retail, Buffalo | 24.5 | 31.5 | 1.28 |
| Stand-alone retail, Atlanta | 60.9 | 75.7 | 1.24 |
| Stand-alone retail, Tucson | 108.6 | 134.2 | 1.24 |

## Peak loads, W/m²

PNNL: the sum of autosized heating / cooling coil capacities (Equipment Summary, Nominal Total Capacity), as printed and with PNNL's sizing factor divided out, and the sum of zone sensible design loads (HVAC Sizing Summary, User Design Load). Tool: the design-day headline (ASHRAE heating steady state at 99.6%; RTS cooling, sensible + latent) and the 8760's coincident peak.

| Case | Side | PNNL coils | PNNL coils ÷ sizing factor | PNNL zones (sensible) | Tool design day | Ratio to coils ÷ factor | Tool coincident (8760) |
|---|---|--:|--:|--:|--:|--:|--:|
| Medium office, Buffalo | Heating | 70.3 | 70.3 | 35.7 | 42.5 | 0.60 | 56.1 |
| Medium office, Buffalo | Cooling | 57.5 | 57.5 | 43.8 | 51.3 | 0.89 | 49.5 |
| Medium office, Atlanta | Heating | 56.2 | 56.2 | 30.4 | 33.4 | 0.59 | 41.4 |
| Medium office, Atlanta | Cooling | 60.5 | 60.5 | 40.3 | 54.1 | 0.89 | 52.7 |
| Medium office, Tucson | Heating | 40.0 | 40.0 | 22.3 | 25.2 | 0.63 | 14.2 |
| Medium office, Tucson | Cooling | 61.8 | 61.8 | 43.9 | 49.8 | 0.81 | 51.5 |
| Stand-alone retail, Buffalo | Heating | 170.5 | 142.1 | 83.9 | 78.9 | 0.56 | 84.6 |
| Stand-alone retail, Buffalo | Cooling | 97.6 | 81.4 | 60.1 | 71.1 | 0.87 | 70.3 |
| Stand-alone retail, Atlanta | Heating | 148.3 | 123.6 | 69.1 | 61.5 | 0.50 | 77.7 |
| Stand-alone retail, Atlanta | Cooling | 105.1 | 87.6 | 61.1 | 83.1 | 0.95 | 82.9 |
| Stand-alone retail, Tucson | Heating | 148.8 | 124.0 | 56.1 | 47.2 | 0.38 | 41.9 |
| Stand-alone retail, Tucson | Cooling | 105.7 | 88.1 | 67.3 | 70.9 | 0.80 | 78.7 |

## Efficiencies used for fuel × eff (from PNNL's own Equipment Summary)

| Case | Fuel heating coil | Electric heating coil | DX cooling, gross rated COP | Water heater thermal efficiency |
|---|--:|--:|--:|--:|
| Medium office, Buffalo | 0.80 | 1.00 | 3.40 | 0.81 |
| Medium office, Atlanta | 0.80 | 1.00 | 3.40 | 0.81 |
| Medium office, Tucson | 0.80 | 1.00 | 3.40 | 0.81 |
| Stand-alone retail, Buffalo | 0.80 | none | 3.55 | 0.82 |
| Stand-alone retail, Atlanta | 0.80 | none | 3.52 | 0.82 |
| Stand-alone retail, Tucson | 0.80 | none | 3.53 | 0.82 |

Capacity-weighted where a building has several. The DX COP is the coil's gross rated COP (EnergyPlus "Nominal Efficiency"); EnergyPlus corrects it hour by hour for temperature and part load, so the annual coil output over its electricity runs above it, and fuel × eff reads low for cooling. The water heaters' published energy factors are 0.18–0.19 (standby-dominated), so gas × thermal efficiency reads high for DHW. That is why the delivered column is the one the ratio is taken against.

## Each case

### Medium office, Buffalo (5A)

- Output: `ASHRAE901_OfficeMedium_STD2019_Buffalo.table.htm`; weather Buffalo Niagara Intl AP NY USA TMY3 WMO#=725280; the tool read it as EPW, Buffalo Niagara Intl AP, NY, USA, no values filled.
- PNNL sized on BUFFALO.NIAGARA.INTL.AP_NY_USA ANN HTG 99.6% CONDNS DB (-16.3 °C) and BUFFALO.NIAGARA.INTL.AP_NY_USA ANN CLG .4% CONDNS DB=>MWB (30.3 °C, range 9.3 K); sizing factors 1 / 1; system supply air 12.8 °C. The tool's design day: heating -16.3 °C, ASHRAE 99.6% heating dry bulb from the EPW header (Climate Design Data 2009 ASHRAE Handbook); cooling month 7, 30.6 °C (Monthly 0.4% derived from EPW, Buffalo Niagara Intl AP, NY, USA (1 year, 8,760 hours); τ Fitted to the clearest days of the weather year (derived)).
- Published: GFA 4982.2 m², 3 storeys; U wall 0.772, roof 0.182, ground 0.221, window 2.062 W/m²K (with films, area-weighted, Envelope Summary); SHGC 0.379; slab F 0.9001 W/m·K; lighting 6.66 W/m², plug and process 11.38 W/m², 18.58 m²/person (Zone Summary); design outdoor air 0.432 L/s·m² (DesignSpecification:OutdoorAir); air-side heat recovery none.
- PNNL energy in, GJ: heating 283.2 gas + 243.2 electric; cooling 134.1 electric; water systems 135.3 gas + 0.0 electric.
- Converted for the tool:
  - Storeys 3 = GFA 4982.2 m² ÷ slab 1660.7 m².
  - Floor-to-floor 3.962 m = gross wall 1977.7 m² ÷ (exposed perimeter 166.37 m × 3).
  - Form factor 1.0636 = (wall 1977.7 + 2 × footprint 1660.7) m² ÷ GFA; the roof is taken as the footprint.
  - WWR per face N 39.6%, E 26.4%, S 39.6%, W 26.4%: each face's published window area over a quarter of the wall, since the tool splits the wall equally (published gross wall N/E/S/W 593.3 / 395.5 / 593.3 / 395.5 m²).
  - Leakage 0.6730 L/s·m² at 75 Pa: the published annual infiltration 8.649 × 10⁶ m³ as a mean 0.2743 m³/s, over 0.112 × the above-grade envelope (3638.4 m²). PNNL's is scheduled and wind-driven; the tool's is constant. That is 0.132 cfm/ft², set beside the tool's grades (leaky 1.8, typical 0.4, tight 0.08 cfm/ft², PNNL-18898 basis): the published mean is used, not a grade.

### Medium office, Atlanta (3A)

- Output: `ASHRAE901_OfficeMedium_STD2019_Atlanta.table.htm`; weather Atlanta-Hartsfield Jackson Intl AP GA USA TMY3 WMO#=722190; the tool read it as EPW, Atlanta-Hartsfield Jackson Intl AP, GA, USA, no values filled.
- PNNL sized on ATLANTA-HARTSFIELD.JACKSON.INTL.AP_GA_USA ANN HTG 99.6% CONDNS DB (-6.3 °C) and ATLANTA-HARTSFIELD.JACKSON.INTL.AP_GA_USA ANN CLG .4% CONDNS DB=>MWB (34.4 °C, range 9.5 K); sizing factors 1 / 1; system supply air 12.8 °C. The tool's design day: heating -6.3 °C, ASHRAE 99.6% heating dry bulb from the EPW header (Climate Design Data 2009 ASHRAE Handbook); cooling month 7, 35.6 °C (Monthly 0.4% derived from EPW, Atlanta-Hartsfield Jackson Intl AP, GA, USA (1 year, 8,760 hours); τ Fitted to the clearest days of the weather year (derived)).
- Published: GFA 4982.2 m², 3 storeys; U wall 0.897, roof 0.221, ground 0.310, window 2.409 W/m²K (with films, area-weighted, Envelope Summary); SHGC 0.250; slab F 1.2636 W/m·K; lighting 6.66 W/m², plug and process 11.38 W/m², 18.58 m²/person (Zone Summary); design outdoor air 0.432 L/s·m² (DesignSpecification:OutdoorAir); air-side heat recovery none.
- PNNL energy in, GJ: heating 37.4 gas + 101.7 electric; cooling 318.1 electric; water systems 124.4 gas + 0.0 electric.
- Converted for the tool:
  - Storeys 3 = GFA 4982.2 m² ÷ slab 1660.7 m².
  - Floor-to-floor 3.962 m = gross wall 1977.7 m² ÷ (exposed perimeter 166.37 m × 3).
  - Form factor 1.0636 = (wall 1977.7 + 2 × footprint 1660.7) m² ÷ GFA; the roof is taken as the footprint.
  - WWR per face N 39.6%, E 26.4%, S 39.6%, W 26.4%: each face's published window area over a quarter of the wall, since the tool splits the wall equally (published gross wall N/E/S/W 593.3 / 395.5 / 593.3 / 395.5 m²).
  - Leakage 0.5521 L/s·m² at 75 Pa: the published annual infiltration 7.095 × 10⁶ m³ as a mean 0.2250 m³/s, over 0.112 × the above-grade envelope (3638.4 m²). PNNL's is scheduled and wind-driven; the tool's is constant. That is 0.109 cfm/ft², set beside the tool's grades (leaky 1.8, typical 0.4, tight 0.08 cfm/ft², PNNL-18898 basis): the published mean is used, not a grade.

### Medium office, Tucson (2B)

- Output: `ASHRAE901_OfficeMedium_STD2019_Tucson.table.htm`; weather Tucson-Davis Monthan AFB AZ USA TMY3 WMO#=722745; the tool read it as EPW, Tucson-Davis Monthan AFB, AZ, USA, no values filled.
- PNNL sized on TUCSON-DAVIS-MONTHAN.AFB_AZ_USA ANN HTG 99.6% CONDNS DB (0.5 °C) and TUCSON-DAVIS-MONTHAN.AFB_AZ_USA ANN CLG .4% CONDNS DB=>MWB (40.8 °C, range 13.3 K); sizing factors 1 / 1; system supply air 12.8 °C. The tool's design day: heating 0.5 °C, ASHRAE 99.6% heating dry bulb from the EPW header (Climate Design Data 2009 ASHRAE Handbook); cooling month 8, 41 °C (Monthly 0.4% derived from EPW, Tucson-Davis Monthan AFB, AZ, USA (1 year, 8,760 hours); τ Fitted to the clearest days of the weather year (derived)).
- Published: GFA 4982.2 m², 3 storeys; U wall 0.937, roof 0.221, ground 0.310, window 2.586 W/m²K (with films, area-weighted, Envelope Summary); SHGC 0.250; slab F 1.2636 W/m·K; lighting 6.66 W/m², plug and process 11.38 W/m², 18.58 m²/person (Zone Summary); design outdoor air 0.432 L/s·m² (DesignSpecification:OutdoorAir); air-side heat recovery none.
- PNNL energy in, GJ: heating 6.5 gas + 7.2 electric; cooling 440.5 electric; water systems 117.2 gas + 0.0 electric.
- Converted for the tool:
  - Storeys 3 = GFA 4982.2 m² ÷ slab 1660.7 m².
  - Floor-to-floor 3.962 m = gross wall 1977.7 m² ÷ (exposed perimeter 166.37 m × 3).
  - Form factor 1.0636 = (wall 1977.7 + 2 × footprint 1660.7) m² ÷ GFA; the roof is taken as the footprint.
  - WWR per face N 39.6%, E 26.4%, S 39.6%, W 26.4%: each face's published window area over a quarter of the wall, since the tool splits the wall equally (published gross wall N/E/S/W 593.3 / 395.5 / 593.3 / 395.5 m²).
  - Leakage 0.5948 L/s·m² at 75 Pa: the published annual infiltration 7.644 × 10⁶ m³ as a mean 0.2424 m³/s, over 0.112 × the above-grade envelope (3638.4 m²). PNNL's is scheduled and wind-driven; the tool's is constant. That is 0.117 cfm/ft², set beside the tool's grades (leaky 1.8, typical 0.4, tight 0.08 cfm/ft², PNNL-18898 basis): the published mean is used, not a grade.

### Stand-alone retail, Buffalo (5A)

- Output: `ASHRAE901_RetailStandalone_STD2019_Buffalo.table.htm`; weather Buffalo Niagara Intl AP NY USA TMY3 WMO#=725280; the tool read it as EPW, Buffalo Niagara Intl AP, NY, USA, no values filled.
- PNNL sized on BUFFALO.NIAGARA.INTL.AP_NY_USA ANN HTG 99.6% CONDNS DB (-16.3 °C) and BUFFALO.NIAGARA.INTL.AP_NY_USA ANN CLG .4% CONDNS DB=>MWB (30.3 °C, range 9.3 K); sizing factors 1.2 / 1.2; system supply air 12.8 °C. The tool's design day: heating -16.3 °C, ASHRAE 99.6% heating dry bulb from the EPW header (Climate Design Data 2009 ASHRAE Handbook); cooling month 7, 30.6 °C (Monthly 0.4% derived from EPW, Buffalo Niagara Intl AP, NY, USA (1 year, 8,760 hours); τ Fitted to the clearest days of the weather year (derived)).
- Published: GFA 2294.0 m², 1 storey; U wall 0.631, roof 0.182, ground 0.076, window 2.057 W/m²K (with films, area-weighted, Envelope Summary); SHGC 0.380; slab F 0.9001 W/m·K; lighting 10.18 W/m², plug and process 5.22 W/m², 7.23 m²/person (Zone Summary); design outdoor air 1.086 L/s·m² (DesignSpecification:OutdoorAir); air-side heat recovery none.
- PNNL energy in, GJ: heating 677.6 gas + 0.0 electric; cooling 73.2 electric; water systems 96.8 gas + 0.0 electric.
- Converted for the tool:
  - Storeys 1 = GFA 2294.0 m² ÷ slab 2294.0 m².
  - Floor-to-floor 6.096 m = gross wall 1177.0 m² ÷ (exposed perimeter 193.08 m × 1).
  - Form factor 2.5131 = (wall 1177.0 + 2 × footprint 2294.0) m² ÷ GFA; the roof is taken as the footprint, skylights (23.8 m²) included as roof.
  - WWR per face N 0.0%, E 0.0%, S 28.5%, W 0.0%: each face's published window area over a quarter of the wall, since the tool splits the wall equally (published gross wall N/E/S/W 330.8 / 257.7 / 330.8 / 257.7 m²).
  - Leakage 1.0233 L/s·m² at 75 Pa: the published annual infiltration 12.546 × 10⁶ m³ as a mean 0.3978 m³/s, over 0.112 × the above-grade envelope (3471.0 m²). PNNL's is scheduled and wind-driven; the tool's is constant. That is 0.201 cfm/ft², set beside the tool's grades (leaky 1.8, typical 0.4, tight 0.08 cfm/ft², PNNL-18898 basis): the published mean is used, not a grade.

### Stand-alone retail, Atlanta (3A)

- Output: `ASHRAE901_RetailStandalone_STD2019_Atlanta.table.htm`; weather Atlanta-Hartsfield Jackson Intl AP GA USA TMY3 WMO#=722190; the tool read it as EPW, Atlanta-Hartsfield Jackson Intl AP, GA, USA, no values filled.
- PNNL sized on ATLANTA-HARTSFIELD.JACKSON.INTL.AP_GA_USA ANN HTG 99.6% CONDNS DB (-6.3 °C) and ATLANTA-HARTSFIELD.JACKSON.INTL.AP_GA_USA ANN CLG .4% CONDNS DB=>MWB (34.4 °C, range 9.5 K); sizing factors 1.2 / 1.2; system supply air 12.8 °C. The tool's design day: heating -6.3 °C, ASHRAE 99.6% heating dry bulb from the EPW header (Climate Design Data 2009 ASHRAE Handbook); cooling month 7, 35.6 °C (Monthly 0.4% derived from EPW, Atlanta-Hartsfield Jackson Intl AP, GA, USA (1 year, 8,760 hours); τ Fitted to the clearest days of the weather year (derived)).
- Published: GFA 2294.0 m², 1 storey; U wall 0.818, roof 0.221, ground 0.106, window 2.404 W/m²K (with films, area-weighted, Envelope Summary); SHGC 0.251; slab F 1.2636 W/m·K; lighting 10.18 W/m², plug and process 5.22 W/m², 7.23 m²/person (Zone Summary); design outdoor air 1.086 L/s·m² (DesignSpecification:OutdoorAir); air-side heat recovery none.
- PNNL energy in, GJ: heating 196.8 gas + 0.0 electric; cooling 194.8 electric; water systems 91.3 gas + 0.0 electric.
- Converted for the tool:
  - Storeys 1 = GFA 2294.0 m² ÷ slab 2294.0 m².
  - Floor-to-floor 6.096 m = gross wall 1177.0 m² ÷ (exposed perimeter 193.08 m × 1).
  - Form factor 2.5131 = (wall 1177.0 + 2 × footprint 2294.0) m² ÷ GFA; the roof is taken as the footprint, skylights (23.8 m²) included as roof.
  - WWR per face N 0.0%, E 0.0%, S 28.5%, W 0.0%: each face's published window area over a quarter of the wall, since the tool splits the wall equally (published gross wall N/E/S/W 330.8 / 257.7 / 330.8 / 257.7 m²).
  - Leakage 0.9219 L/s·m² at 75 Pa: the published annual infiltration 11.303 × 10⁶ m³ as a mean 0.3584 m³/s, over 0.112 × the above-grade envelope (3471.0 m²). PNNL's is scheduled and wind-driven; the tool's is constant. That is 0.181 cfm/ft², set beside the tool's grades (leaky 1.8, typical 0.4, tight 0.08 cfm/ft², PNNL-18898 basis): the published mean is used, not a grade.

### Stand-alone retail, Tucson (2B)

- Output: `ASHRAE901_RetailStandalone_STD2019_Tucson.table.htm`; weather Tucson-Davis Monthan AFB AZ USA TMY3 WMO#=722745; the tool read it as EPW, Tucson-Davis Monthan AFB, AZ, USA, no values filled.
- PNNL sized on TUCSON-DAVIS-MONTHAN.AFB_AZ_USA ANN HTG 99.6% CONDNS DB (0.5 °C) and TUCSON-DAVIS-MONTHAN.AFB_AZ_USA ANN CLG .4% CONDNS DB=>MWB (40.8 °C, range 13.3 K); sizing factors 1.2 / 1.2; system supply air 12.8 °C. The tool's design day: heating 0.5 °C, ASHRAE 99.6% heating dry bulb from the EPW header (Climate Design Data 2009 ASHRAE Handbook); cooling month 6, 42 °C (Monthly 0.4% derived from EPW, Tucson-Davis Monthan AFB, AZ, USA (1 year, 8,760 hours); τ Fitted to the clearest days of the weather year (derived)).
- Published: GFA 2294.0 m², 1 storey; U wall 0.977, roof 0.221, ground 0.106, window 2.574 W/m²K (with films, area-weighted, Envelope Summary); SHGC 0.251; slab F 1.2636 W/m·K; lighting 10.18 W/m², plug and process 5.22 W/m², 7.23 m²/person (Zone Summary); design outdoor air 1.086 L/s·m² (DesignSpecification:OutdoorAir); air-side heat recovery none.
- PNNL energy in, GJ: heating 11.5 gas + 0.0 electric; cooling 280.6 electric; water systems 87.7 gas + 0.0 electric.
- Converted for the tool:
  - Storeys 1 = GFA 2294.0 m² ÷ slab 2294.0 m².
  - Floor-to-floor 6.096 m = gross wall 1177.0 m² ÷ (exposed perimeter 193.08 m × 1).
  - Form factor 2.5131 = (wall 1177.0 + 2 × footprint 2294.0) m² ÷ GFA; the roof is taken as the footprint, skylights (23.8 m²) included as roof.
  - WWR per face N 0.0%, E 0.0%, S 28.5%, W 0.0%: each face's published window area over a quarter of the wall, since the tool splits the wall equally (published gross wall N/E/S/W 330.8 / 257.7 / 330.8 / 257.7 m²).
  - Leakage 1.2077 L/s·m² at 75 Pa: the published annual infiltration 14.806 × 10⁶ m³ as a mean 0.4695 m³/s, over 0.112 × the above-grade envelope (3471.0 m²). PNNL's is scheduled and wind-driven; the tool's is constant. That is 0.238 cfm/ft², set beside the tool's grades (leaky 1.8, typical 0.4, tight 0.08 cfm/ft², PNNL-18898 basis): the published mean is used, not a grade.

## What could not be matched, or is not published in a form the tool takes

- Schedules, setpoints and setbacks, HVAC hours: the tool's own type defaults (Heat Balance Studio's PNNL 90.1-2004 scorecard schedules; 21/24 °C occupied, 15.6/29.4 °C setback). The 90.1-2019 prototypes' own schedules are in the IDF as Schedule:Compact and are not transcribed; PNNL's design-day thermostat at peak, 21/24 °C, matches the tool's occupied pair.
- People: the tool's Ch. 18 Table 1 row (owner, 17 Oct 2026) for heat per person; only the published DENSITY (m²/person) is taken. PNNL's activity schedule is not transcribed.
- Plug and process loads go wholly to the space in the tool. The office's include its elevators (published in Interior Equipment, all sensible to the zones in PNNL's Sensible Heat Gain Summary).
- Wall split: the tool splits the gross wall equally N/E/S/W (D16, form factor as the input). The window area on each face is kept exact through a per-face WWR; the opaque wall per face is not.
- Skylights (Stand-alone retail): the tool has no skylight; their area is counted as roof at the roof U, and the daylighting controls PNNL models are absent.
- Plenums (Medium office): PNNL models a return plenum per floor; the tool has none.
- Infiltration: PNNL's is scheduled (lower with the HVAC on) and wind-driven, plus door infiltration at the entrance; the tool takes one constant flow, set here to PNNL's published annual mean.
- Ground: PNNL uses the F-factor method against its own ground temperatures; the tool takes the published F-factor floors' area-weighted U to its resolved ground temperature in the 8760, and the published F-factor on the heating design day.
- Surface colour: PNNL publishes solar reflectance 0.30 (absorptance 0.70) on walls and roof; the tool takes only "light" or "dark" and is left at its default, dark. No published value maps onto either class.
- Mass class: not published as an ISO 13790 class; the tool's default, medium. Wall and roof CTS take the steel-stud wall and metal-deck roof, the published layers' nearest representative assemblies.
- HVAC system effects are in PNNL's delivered heat and not in the tool's ideal loads: VAV reheat after cooling to 12.8 °C (office), economizers, supply-fan heat in the airstream (counted by PNNL in the cooling coil load), DCV and part-load cycling. The tool reports building loads with outdoor air brought to 55 °F at the coil.
- DHW: the tool's annual hot water is an input, not a calculation. Since 17 Oct 2026 the commercial default IS PNNL's 90.1-2019 water heater use side (data/dhw/, owner's decision), so this row is circular: Stand-alone retail is 1.00 by construction, and the Medium office reads below 1 because the tool's office-large blends the Medium and Large Office prototypes floor-area-weighted.
- Peak loads: PNNL publishes autosized coil capacities and zone sensible design loads, not a whole-building design load. The coils carry PNNL's sizing factors (1.0 for the office, 1.2 for retail; Sizing:Parameters), shown divided out in their own column. The coil sums are non-coincident across zones and AHUs and include fan heat and VAV reheat sizing; the zone sums exclude outdoor air. Neither is the tool's design-day quantity; both are shown beside it.
- Design weather: heating takes the TMY3 EPW header's 99.6% dry bulb (2009 Handbook), the same value PNNL sized on. Cooling takes its dry bulb from the year's own monthly 0.4% (the tool reads monthly cooling days only from a DDY, and none is published with the prototypes), within about 1 K of PNNL's annual 0.4% day (both printed in each case). The cooling design day's clear-sky τb/τd are fitted to the year.

## Not used

- Primary school: its published plug and process density (51.7 W/m² in Buffalo) is dominated by the kitchen, which this tool excludes from the school type (no exhaust model). Comparing it would compare the kitchen.
- The prototypes' hourly results: PNNL publishes the tabular (annual, monthly, sizing) output only, so hourly shape is not checked.

