/**
 * Units. The engine works in canonical SI and never learns which system is on
 * screen. Converted on the way in from a user and on the way out to a screen,
 * here and nowhere else (rule 1). Default display is IP (D5).
 *
 * Two traps the siblings paid for, held apart by type:
 *  - a temperature and a temperature DIFFERENCE convert differently (10 K is
 *    18 °F of difference, not 50 °F);
 *  - ft²/ton is a RECIPROCAL of a cooling intensity: a bigger number is a
 *    smaller load. It is its own quantity so nothing compares it as a load.
 *
 * Everything printed with a unit reads it from `LABELS[units]` (rule 2).
 */

export type UnitSystem = 'IP' | 'SI';
export const DEFAULT_UNITS: UnitSystem = 'IP';

export type Quantity =
  /** °C → °F. */
  | 'temperature'
  /** K → °F of difference. */
  | 'temperatureDelta'
  /** W → kBtu/h | kW. */
  | 'load'
  /** W → tons | kW. */
  | 'coolingLoad'
  /** Wh → MMBtu | MWh. */
  | 'energy'
  /** kWh/m²·yr → kBtu/ft²·yr | kWh/m²·yr. */
  | 'energyIntensity'
  /** W/m² → Btu/h·ft² | W/m². */
  | 'loadIntensity'
  /** W/m² of cooling → ft²/ton (reciprocal) | W/m². */
  | 'coolingIntensity'
  /** m² → ft² | m². */
  | 'area'
  /** m → ft | m. */
  | 'length'
  /** W/m²K → Btu/h·ft²·°F | W/m²K. */
  | 'uValue'
  /** m³/s → cfm | L/s. */
  | 'airflow'
  /** m³/s per m² → cfm/ft² | L/s·m²: supply air per floor area. */
  | 'airflowIntensity'
  /** W/K → Btu/h·°F | W/K. */
  | 'conductance'
  /** W → Btu/h | W: a person's heat. */
  | 'power'
  /** W/m² → W/ft² | W/m²: lighting and equipment densities, as codes print them. */
  | 'powerDensity'
  /** W/m·K → Btu/h·ft·°F | W/m·K: a slab edge's F-factor. */
  | 'linearConductance'
  /** m²K/W → h·ft²·°F/Btu | m²K/W: thermal resistance, 1/U. */
  | 'rValue';

/** Watts in one Btu/h (International Table Btu). */
export const W_PER_BTUH = 0.29307107;
export const M2_PER_FT2 = 0.09290304;
export const M_PER_FT = 0.3048;
/** One ton of refrigeration: 12,000 Btu/h. */
export const W_PER_TON = 12_000 * W_PER_BTUH;
/** Wh in one MMBtu. */
export const WH_PER_MMBTU = 1e6 * W_PER_BTUH;
/** W/m²K in one Btu/h·ft²·°F. */
export const W_M2K_PER_IP_U = W_PER_BTUH / M2_PER_FT2 * 1.8;
export const M3S_PER_CFM = 0.0283168466 / 60;

export const LABELS: Record<UnitSystem, Record<Quantity, string>> = {
  IP: {
    temperature: '°F',
    temperatureDelta: '°F',
    load: 'kBtu/h',
    coolingLoad: 'tons',
    energy: 'MMBtu',
    energyIntensity: 'kBtu/ft²·yr',
    loadIntensity: 'Btu/h·ft²',
    coolingIntensity: 'ft²/ton',
    area: 'ft²',
    length: 'ft',
    uValue: 'Btu/h·ft²·°F',
    airflow: 'cfm',
    airflowIntensity: 'cfm/ft²',
    conductance: 'Btu/h·°F',
    power: 'Btu/h',
    powerDensity: 'W/ft²',
    linearConductance: 'Btu/h·ft·°F',
    rValue: 'h·ft²·°F/Btu',
  },
  SI: {
    temperature: '°C',
    temperatureDelta: 'K',
    load: 'kW',
    coolingLoad: 'kW',
    energy: 'MWh',
    energyIntensity: 'kWh/m²·yr',
    loadIntensity: 'W/m²',
    coolingIntensity: 'W/m²',
    area: 'm²',
    length: 'm',
    uValue: 'W/m²K',
    airflow: 'L/s',
    airflowIntensity: 'L/s·m²',
    conductance: 'W/K',
    power: 'W',
    powerDensity: 'W/m²',
    linearConductance: 'W/m·K',
    rValue: 'm²K/W',
  },
};

/** Canonical SI → the number shown in `units`. */
export function toDisplay(q: Quantity, si: number, units: UnitSystem): number {
  if (units === 'SI') {
    switch (q) {
      case 'load':
      case 'coolingLoad':
        return si / 1000;
      case 'energy':
        return si / 1e6;
      case 'airflow':
      case 'airflowIntensity':
        return si * 1000;
      default:
        return si;
    }
  }
  switch (q) {
    case 'temperature':
      return si * 1.8 + 32;
    case 'temperatureDelta':
      return si * 1.8;
    case 'load':
      return si / W_PER_BTUH / 1000;
    case 'coolingLoad':
      return si / W_PER_TON;
    case 'energy':
      return si / WH_PER_MMBTU;
    case 'energyIntensity':
      // kWh/m² → kBtu/ft²: 1 kWh = 3.412 kBtu, per ft² is × 0.0929.
      return (si * 1000 * M2_PER_FT2) / W_PER_BTUH / 1000;
    case 'loadIntensity':
      return (si * M2_PER_FT2) / W_PER_BTUH;
    case 'coolingIntensity':
      return W_PER_TON / (si * M2_PER_FT2);
    case 'area':
      return si / M2_PER_FT2;
    case 'length':
      return si / M_PER_FT;
    case 'uValue':
      return si / W_M2K_PER_IP_U;
    case 'airflow':
      return si / M3S_PER_CFM;
    case 'airflowIntensity':
      return (si / M3S_PER_CFM) * M2_PER_FT2;
    case 'conductance':
      return (si / W_PER_BTUH) / 1.8;
    case 'power':
      return si / W_PER_BTUH;
    case 'powerDensity':
      return si * M2_PER_FT2;
    case 'linearConductance':
      return (si * M_PER_FT) / W_PER_BTUH / 1.8;
    case 'rValue':
      return si * W_M2K_PER_IP_U;
  }
}

/** A number typed in `units` → canonical SI: the exact inverse of `toDisplay`. */
export function fromDisplay(q: Quantity, shown: number, units: UnitSystem): number {
  if (units === 'SI') {
    switch (q) {
      case 'load':
      case 'coolingLoad':
        return shown * 1000;
      case 'energy':
        return shown * 1e6;
      case 'airflow':
      case 'airflowIntensity':
        return shown / 1000;
      default:
        return shown;
    }
  }
  switch (q) {
    case 'temperature':
      return (shown - 32) / 1.8;
    case 'temperatureDelta':
      return shown / 1.8;
    case 'load':
      return shown * 1000 * W_PER_BTUH;
    case 'coolingLoad':
      return shown * W_PER_TON;
    case 'energy':
      return shown * WH_PER_MMBTU;
    case 'energyIntensity':
      return (shown * 1000 * W_PER_BTUH) / (1000 * M2_PER_FT2);
    case 'loadIntensity':
      return (shown * W_PER_BTUH) / M2_PER_FT2;
    case 'coolingIntensity':
      return W_PER_TON / (shown * M2_PER_FT2);
    case 'area':
      return shown * M2_PER_FT2;
    case 'length':
      return shown * M_PER_FT;
    case 'uValue':
      return shown * W_M2K_PER_IP_U;
    case 'airflow':
      return shown * M3S_PER_CFM;
    case 'airflowIntensity':
      return (shown * M3S_PER_CFM) / M2_PER_FT2;
    case 'conductance':
      return shown * W_PER_BTUH * 1.8;
    case 'power':
      return shown * W_PER_BTUH;
    case 'powerDensity':
      return shown / M2_PER_FT2;
    case 'linearConductance':
      return (shown * W_PER_BTUH * 1.8) / M_PER_FT;
    case 'rValue':
      return shown / W_M2K_PER_IP_U;
  }
}

/**
 * U ⇄ R: a reciprocal, so a unit bug here is silent and large (rule 1). R in
 * m²K/W canonically; ft²·°F·h/Btu in IP. Converting R is converting 1/U.
 */
export function rFromU(uSi: number, units: UnitSystem): number {
  return toDisplay('rValue', 1 / uSi, units);
}
export function uFromR(rShown: number, units: UnitSystem): number {
  return 1 / fromDisplay('rValue', rShown, units);
}

/** A number formatted for its quantity: thousands separated, sensible digits. */
export function format(q: Quantity, si: number, units: UnitSystem, digits?: number): string {
  const v = toDisplay(q, si, units);
  const d = digits ?? (Math.abs(v) >= 100 ? 0 : Math.abs(v) >= 10 ? 1 : 2);
  return v.toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d });
}

/** The number and its label: "3,251 kBtu/h". */
export function withUnit(q: Quantity, si: number, units: UnitSystem, digits?: number): string {
  return `${format(q, si, units, digits)} ${LABELS[units][q]}`;
}
