import { describe, expect, it } from 'vitest';

import { designDayObjects, parseDdy } from '@peasestudio/weather';

/** The layout of a real Climate.OneBuilding DDY, with synthetic numbers. */
const day = (name: string, month: number, db: number, range: number, wb: number, wind: number, tau: [string, string]) => `
 ! ${name}, a comment line that would match a loose pattern: Htg 99.6% MaxDB=-99
 SizingPeriod:DesignDay,
  ${name},     !- Name
  ${month},      !- Month
         21,      !- Day of Month
  SummerDesignDay,!- Day Type
  ${db},      !- Maximum Dry-Bulb Temperature {C}
  ${range},      !- Daily Dry-Bulb Temperature Range {C}
 DefaultMultipliers, !- Dry-Bulb Temperature Range Modifier Type
           ,      !- Dry-Bulb Temperature Range Modifier Day Schedule Name
    Wetbulb,      !- Humidity Condition Type
  ${wb},      !- Wetbulb at Maximum Dry-Bulb {C}
           ,      !- Humidity Indicating Day Schedule Name
           ,      !- Humidity Ratio at Maximum Dry-Bulb {kgWater/kgDryAir}
           ,      !- Enthalpy at Maximum Dry-Bulb {J/kg}
           ,      !- Daily Wet-Bulb Temperature Range {deltaC}
    101281.,      !- Barometric Pressure {Pa}
  ${wind},      !- Wind Speed {m/s} design conditions vs. traditional 3.35 m/s (7mph)
        240,      !- Wind Direction {Degrees; N=0, S=180}
         No,      !- Rain {Yes/No}
         No,      !- Snow on ground {Yes/No}
         No,      !- Daylight Savings Time Indicator
   ASHRAETau2017, !- Solar Model Indicator
           ,      !- Beam Solar Day Schedule Name
           ,      !- Diffuse Solar Day Schedule Name
  ${tau[0]},      !- ASHRAE Clear Sky Optical Depth for Beam Irradiance (taub)
  ${tau[1]};      !- ASHRAE Clear Sky Optical Depth for Diffuse Irradiance (taud)
`;

const DDY = [
  day('Test Ann Htg 99.6% Condns DB', 1, -13.1, 0, -13.1, 7.1, ['', '']),
  day('Test Ann Htg 99% Condns DB', 1, -10.2, 0, -10.2, 7.1, ['', '']),
  // The trap: a WIND design day whose name contains "Htg 99.6%".
  day('Test Ann Htg Wind 99.6% Condns WS=>MCDB', 1, 12.5, 0, 0, 12.5, ['', '']),
  day('Test Ann Clg .4% Condns DB=>MWB', 7, 32.8, 10.6, 22.9, 5.9, ['0.463', '2.248']),
  day('Test Ann Clg .4% Condns WB=>MDB', 7, 29.9, 10.6, 24.4, 5.9, ['0.463', '2.248']),
  day('Test July .4% Condns DB=>MCWB', 7, 35.0, 8.0, 24.3, 4.3, ['0.463', '2.248']),
  day('Test August .4% Condns DB=>MCWB', 8, 34.6, 7.6, 24.3, 4.3, ['0.436', '2.312']),
  day('Test August 2% Condns DB=>MCWB', 8, 31.0, 7.6, 23.0, 4.3, ['0.436', '2.312']),
  // A commented-out object is not read.
  ' !SizingPeriod:DesignDay,\n !  Test Ann Htg 99.6% Condns DB, !- Name\n !  -40; !- Maximum Dry-Bulb Temperature {C}\n',
].join('\n');

describe('DDY', () => {
  it('reads the 99.6% and 99% heating days and never the wind day', () => {
    const f = parseDdy(DDY);
    expect(f.heating996?.maxDryBulb).toBe(-13.1);
    expect(f.heating996?.name).toBe('Test Ann Htg 99.6% Condns DB');
    expect(f.heating99?.maxDryBulb).toBe(-10.2);
    expect(f.all.some((d) => d.maxDryBulb === -40)).toBe(false);
  });

  it('reads the annual 0.4% cooling day with its coincident wet bulb, range and clear-sky taus', () => {
    const c = parseDdy(DDY).coolingAnnual['0.4']!;
    expect(c).toMatchObject({ month: 7, day: 21, maxDryBulb: 32.8, dailyRange: 10.6, wetBulb: 22.9, pressurePa: 101281, windMs: 5.9, taub: 0.463, taud: 2.248 });
  });

  it('does not take the WB=>MDB day for the DB=>MWB one', () => {
    expect(parseDdy(DDY).coolingAnnual['0.4']!.maxDryBulb).toBe(32.8);
  });

  it('files monthly cooling days by month and percent', () => {
    const m = parseDdy(DDY).coolingMonthly;
    expect(m['0.4']![6]).toMatchObject({ maxDryBulb: 35, taub: 0.463, taud: 2.248 });
    expect(m['0.4']![7]).toMatchObject({ maxDryBulb: 34.6, taub: 0.436, taud: 2.312 });
    expect(m['0.4']![0]).toBeNull();
    expect(m['2']![7]!.maxDryBulb).toBe(31);
  });

  it('reads past the semicolon inside "{Degrees; N=0, S=180}" to the last field', () => {
    // A regex to the first ";" cut every object at Wind Direction and lost taub and taud.
    const bodies = designDayObjects(DDY);
    expect(bodies).toHaveLength(8);
    expect(bodies[3]).toContain('(taud)');
  });

  it('says so when there is nothing to read', () => {
    expect(parseDdy('nothing here').problems).toEqual(['No design days were found in this file.']);
  });
});
