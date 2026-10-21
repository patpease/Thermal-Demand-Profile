import type { UnitSystem } from '../model/units.ts';
import { withUnit } from '../model/units.ts';

/**
 * The Learn tab: how the numbers are made, where every borrowed number comes
 * from, and — ONLY here (rule 9) — the scope and limitations.
 *
 * Content as data, so a test can hold it to the rules: every section names
 * its sources, and the scope section exists here and nowhere else. A
 * paragraph that states a quantity is a function of the unit system (rule 2).
 */
export type Paragraph = string | ((units: UnitSystem) => string);

/** 15 ft, 55 °F: the quantities the prose names, in canonical SI. */
const PERIMETER_M = 4.572;
const SUPPLY_C = 12.7778;
/** 1 cfm/ft², the hospital’s supply (owner, R12), in canonical m³/s per m². */
const HOSPITAL_SUPPLY = 0.0283168466 / 60 / 0.09290304;

export interface LearnSection {
  readonly id: string;
  readonly title: string;
  readonly paragraphs: readonly Paragraph[];
  /** Keys into SOURCES. */
  readonly sources: readonly SourceId[];
}

export const SOURCES = {
  'ashrae-ch14': 'ASHRAE Handbook—Fundamentals (2021), Ch. 14, Climatic Design Information: sun position, the clear-sky model (τb, τd), the daily dry-bulb range profile, sky diffuse on tilted surfaces by the anisotropy index. Near sunrise and sunset sin β is held at 0.01745, as pvlib-python does.',
  'ashrae-ch18': 'ASHRAE Handbook—Fundamentals (2021), Ch. 18, Nonresidential Cooling and Heating Load Calculations: the heating steady state, the radiant time series method and its radiant time factors (Tables 19 and 20), radiant fractions (Tables 1, 3 and 14), heat per person (Table 1), sol-air temperature, q = 3010·Q·ΔW.',
  'ashrae-ch1': 'ASHRAE Handbook—Fundamentals (2017), Ch. 1, Psychrometrics: saturation pressure (Hyland–Wexler), humidity ratio, wet bulb, the standard atmosphere.',
  'iso-13790': 'ISO 13790:2008, Energy performance of buildings — Calculation of energy use for space heating and cooling: the simple hourly 5R1C method (Annex C), construction classes (Table 12), F_w.',
  'iso-13786': 'ISO 13786, Thermal performance of building components — Dynamic thermal characteristics: the layer-matrix method, decrement factor and time lag.',
  'iso-6946': 'ISO 6946, Building components and building elements — Thermal resistance: surface resistances R_si and R_se.',
  'ashrae-90.1-g': 'ASHRAE 90.1 Appendix G, Table G3.1: 15 ft (4.57 m) perimeter zones.',
  'pnnl-23269': 'Goel et al., Enhancements to ASHRAE Standard 90.1 Prototype Building Models, PNNL-23269 (2014), §2.4.5: the prototypes start HVAC 2 h before occupancy (pnnl.gov/main/publications/external/technical_reports/PNNL-23269.pdf).',
  'ashrae-90.1-start': 'ASHRAE 90.1-2016 and 90.1-2022, §6.4.3.3.3 Optimum Start Controls: systems with setback start ahead of occupancy to reach the occupied setpoint; 90.1-2022 §6.4.3.4.2 Shutoff Damper Controls: outdoor air dampers closed during preoccupancy warm-up and cool-down.',
  'ashrae-g36': 'ASHRAE Guideline 36-2021, High-Performance Sequences of Operation for HVAC Systems, §5.3.7: warm-up and cool-down to the occupied setpoint as a step, minimum outdoor air off outside occupied mode.',
  'ashrae-62.1': 'ASHRAE 62.1, Table 6.2.2.1: ventilation rate procedure, Rp × people + Ra × area.',
  'pnnl-18898': 'Gowri, Winiarski and Jarnagin, Infiltration Modeling Guidelines for Commercial Building Energy Analysis, PNNL-18898 (2009): 75 Pa leakage to in-service infiltration, × 0.112.',
  'pnnl-prototypes': 'PNNL prototype building scorecards, ASHRAE 90.1-2004 models: occupancy, equipment and schedules (via Heat Balance Studio’s cited sheet).',
  'ashrae-90.1-bam': 'ASHRAE 90.1 Building Area Method: lighting power densities (via Heat Balance Studio’s cited sheet).',
  'burch-2007': 'Burch and Christensen, Towards Development of an Algorithm for Mains Water Temperature, NREL (2007): the mains correlation EnergyPlus also uses.',
  'pnnl-901-2019': 'PNNL / U.S. DOE Building Energy Codes Program, ASHRAE 90.1-2019 commercial prototype building models (EnergyPlus), published results (energycodes.gov/prototype-building-models): annual service hot water delivered by the water heaters (use side), per m² of building area, for each commercial type with a prototype.',
  'nlr-stock': 'ComStock™ 2025 Release 3 and ResStock™ 2025 Release 1, National Laboratory of the Rockies (NLR), with funding from the U.S. Department of Energy: annual thermal intensities, via Thermal Network Studio. CC BY 4.0.',
  'open-meteo': 'Open-Meteo.com, ERA5 reanalysis (Copernicus), CC BY 4.0: hourly weather years and the place search.',
  'iso-15927-4': 'ISO 15927-4, Hygrothermal performance of buildings — Calculation and presentation of climatic data — Part 4: Hourly data for assessing the annual energy use for heating and cooling: typical-month selection.',
  'iso-15927-4-papers': 'Libralato, Murano, De Angelis, Saro and Corrado, Generation of Moisture Reference Years for Interstitial Condensation Risk Assessment, IBPSA Building Simulation 2019; Kalamees and Kurnitski, Estonian test reference year for energy calculations, Proc. Estonian Acad. Sci. Eng. 12(1) 2006: the ISO 15927-4 ranking and wind steps.',
  tmygen: 'Salehi, tmygen (MIT), github.com/shahabsalehi/Typical-Meteorological-Year-generation: the Finkelstein–Schafer distance and month-seam smoothing, ported.',
  'emu-passive': 'EMU Passive, Building form factor (emupassive.com/building-form-factor): envelope area ÷ floor area; here on gross floor area.',
} as const;

export type SourceId = keyof typeof SOURCES;

export const LEARN: readonly LearnSection[] = [
  {
    id: 'two-calculations',
    title: 'Two calculations, one building',
    paragraphs: [
      'The headline peaks are design-day values. Heating is ASHRAE’s steady state at the 99.6% dry bulb: conduction through every surface, infiltration and outdoor air, with no credit for sun or internal gains. Cooling is the radiant time series method on the 21st of each month from May to October at that month’s 0.4% condition; the highest month is reported.',
      (u) => `The 8760 is a separate model: five zones — a core and a ${withUnit('length', PERIMETER_M, u, 0)} perimeter zone on each face, north, east, south and west, mitred at the corners — each an ISO 13790 five-resistance, one-capacitance network, stepped hour by hour through a whole weather year with ideal loads. RTS is never used for the year: ASHRAE writes that it should not be used for annual energy simulation.`,
      'The two peaks differ on purpose. The 8760’s highest hour — the coincident peak — includes what the morning warm-up has not recovered from a night or weekend setback, which the steady-state heating method leaves out, and real weather rather than a design condition.',
    ],
    sources: ['ashrae-ch18', 'iso-13790', 'ashrae-90.1-g'],
  },
  {
    id: 'warmup',
    title: 'Morning warm-up',
    paragraphs: [
      'A type with scheduled HVAC starts it two hours before each scheduled start. In those two hours the zones take the occupied heating and cooling setpoints at once, as a step, and the outdoor air dampers stay closed. Outdoor air begins at the scheduled start, and the warm-up hours are not counted as occupied.',
      'The warm-up runs on every day the HVAC starts, the first workday after a set-back weekend included. A day with no HVAC has none, and a type with HVAC on all day is unchanged. The design days do not use it: heating stays the steady state and cooling the radiant time series.',
    ],
    sources: ['pnnl-23269', 'ashrae-90.1-start', 'ashrae-g36'],
  },
  {
    id: 'geometry',
    title: 'Geometry from four numbers',
    paragraphs: [
      'Envelope area is form factor × gross floor area. Roof and ground floor are each the footprint (GFA ÷ storeys); the rest is wall, split equally north, east, south and west, and the window-to-wall ratio cuts the glass out of it.',
      (u) =>
        `The wall area implies a perimeter. The perimeter zone is a ${withUnit('length', PERIMETER_M, u, 0)} ring inside the rectangle with that perimeter and footprint; a plan narrower than ${withUnit('length', 2 * PERIMETER_M, u, 0)} is all perimeter.`,
    ],
    sources: ['emu-passive', 'ashrae-90.1-g'],
  },
  {
    id: 'air',
    title: 'Infiltration and outdoor air',
    paragraphs: [
      'Infiltration is the envelope’s 75 Pa leakage brought to in-service conditions with PNNL’s single factor, over the above-grade envelope. It enters each zone at outdoor temperature.',
      (u) => `Outdoor air is conditioned at the air-handling coil to a ${withUnit('temperature', SUPPLY_C, u, 0)} supply and delivered to both zones by floor share. In a zone it arrives cool and offsets cooling; at the coil, heating or cooling it to supply is a load of its own, reported beside the zones’ and never netted against them. Heat recovery, when given, is sensible only.`,
      (u) => `Supply airflow is the outdoor air unless you enter more; a hospital supplies ${withUnit('airflowIntensity', HOSPITAL_SUPPLY, u, 1)}, about half of it outdoor air (owner’s default, roughly ASHRAE 170). The extra is return air, mixed with the outdoor air before the coil. The mixed air temperature is worked out every hour, and the coil heats or cools it to supply. Every zone then receives the whole supply cool, and a zone that does not need that cooling reheats it. That is reheat, counted as heating in the zone, while the coil’s cooling stands beside it. It is how a high air change rate, as in a hospital, makes simultaneous heating and cooling. On the heating design day the zones reheat the whole supply, while the return air warms the mix so the coil heats that much less. The cooling design day takes the building as one block, where the return air’s cooling and its reheat cancel. In the hourly year neither cancels: each zone and the coil are counted on their own.`,
    ],
    sources: ['pnnl-18898', 'ashrae-62.1'],
  },
  {
    id: 'sun',
    title: 'Sun and glass',
    paragraphs: [
      'Sun position, clear-sky irradiance and sky diffuse on walls (by the anisotropy index) follow ASHRAE Ch. 14 (2021). Opaque surfaces see sol-air temperature. Glass passes SHGC × F_w of the incident sun — ISO 13790’s F_w = 0.9 — until ASHRAE’s angular SHGC is supplied.',
      'Clear-sky optical depths come from a dropped DDY; otherwise they are fitted to the five clearest days of each month in the weather year and labelled derived.',
    ],
    sources: ['ashrae-ch14', 'ashrae-ch18', 'iso-13790'],
  },
  {
    id: 'conduction',
    title: 'Conduction time series',
    paragraphs: [
      'The cooling design day delays heat through walls and roofs with conduction time series. Until ASHRAE’s Ch. 18 tables are supplied, this tool generates its own for six representative assemblies: the periodic response of each assembly’s layers to a daily train of sol-air pulses, divided by U, by the layer-matrix method. An independent time-stepping solution agrees within 0.4 percentage points in every hour.',
    ],
    sources: ['iso-13786', 'iso-6946', 'ashrae-ch18'],
  },
  {
    id: 'simultaneous',
    title: 'Simultaneous load and heat recovery',
    paragraphs: [
      'Each hour’s simultaneous load is the smaller of space heating and total cooling: heat a recovery chiller could move from one to the other.',
      'The suggested chiller size is where capacity × hours at full capacity is largest — the biggest rectangle under the simultaneous load duration curve. Equivalent full-load hours are the heat it recovers ÷ its capacity.',
    ],
    sources: [],
  },
  {
    id: 'dhw',
    title: 'Domestic hot water',
    paragraphs: [
      'Hot water is its own column and never part of space heating. The annual quantity for a commercial type is PNNL’s 90.1-2019 prototype result for the climate zone: the heat its water heaters delivered to the draws. Homes, and the supermarket (no prototype), take the building stock’s; the hour-by-hour shape is a daily draw profile, scaled day by day by how far the mains water must be lifted to the supply temperature.',
    ],
    sources: ['pnnl-901-2019', 'nlr-stock', 'burch-2007'],
  },
  {
    id: 'weather',
    title: 'Weather years',
    paragraphs: [
      'The default weather is a typical year built from the last ten whole years of ERA5 reanalysis. For each calendar month and each of dry bulb, global horizontal irradiance and relative humidity, every year’s daily means are scored against the ten-year distribution by the Finkelstein–Schafer statistic, with ISO 15927-4’s cumulative distributions K/(N+1) and J/(n+1); the scores are ranked and the ranks summed, and of the three best the year whose monthly mean wind is nearest the ten-year mean is taken. Twelve real months are joined, and the eight hours either side of each join are interpolated — except irradiance, which a join at midnight would otherwise spread across the night.',
      'An actual year, a dropped EPW (historic or a morphed future file) and any design-day file replace it, and every result is labelled with the weather it used.',
    ],
    sources: ['iso-15927-4', 'iso-15927-4-papers', 'tmygen', 'open-meteo'],
  },
  {
    id: 'stock',
    title: 'Stock check',
    paragraphs: [
      'Annual space heating and cooling are compared with the spread of ComStock and ResStock across vintages for the same type mix and climate zone. The comparison is flagged, never used to adjust the result: the building’s own geometry and envelope drive the numbers.',
    ],
    sources: ['nlr-stock'],
  },
  {
    id: 'scope',
    title: 'Scope and limitations',
    paragraphs: [
      'This is an early-stage, physically based load shape for plant sizing conversations, heat pump and thermal storage screening, and heat recovery screening, and a seed for later energy models. It is not a zone-by-zone ASHRAE load calculation, an energy model, or a compliance tool.',
      'It reports thermal loads — what the plant must deliver — never fuel or electricity. Process loads are not modelled in this version; process cooling is shown as a placeholder.',
      'Each building is five zones on one envelope (two, a perimeter ring and a core, when the plan is too small for a core with four faces), with ideal loads: no system, no reheat, no economiser, no fan heat. Weekend operation follows simple rules. Values not yet supplied from their published sources are listed as missing rather than guessed.',
    ],
    sources: [],
  },
];
