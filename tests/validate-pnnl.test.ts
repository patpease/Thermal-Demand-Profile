/**
 * The PNNL check's pure half (scripts/validate/pnnl-lib.ts) on a small
 * synthetic EnergyPlus output and input, built here in the shape EnergyPlus
 * writes them. The check itself (`npm run validate:pnnl`) is not part of the
 * suite: it reads PNNL's published files, which are not committed.
 */
import { describe, expect, it } from 'vitest';

import { surfaces } from '../src/engine/geometry.ts';
import { typeDefaults } from '../src/model/defaults.ts';
import { ORIENTATIONS } from '../src/model/types.ts';
import {
  htmTables,
  idfObjects,
  num,
  pnnlDelivered,
  pnnlFuelTimesEfficiency,
  publishedFacts,
  records,
  table,
  toolCase,
  toolInfiltrationFlow,
} from '../scripts/validate/pnnl-lib.ts';

type Cells = readonly (string | number)[];

/** One EnergyPlus table: the FullName comment, then rows of cells. */
const tbl = (fullName: string, rows: readonly Cells[]) =>
  `<b>x</b><br><br>\n<!-- FullName:${fullName}-->\n<table border="1" cellpadding="4" cellspacing="0">\n${rows
    .map((r) => `  <tr>\n${r.map((c) => `    <td align="right">${c}</td>`).join('\n')}\n  </tr>`)
    .join('\n')}\n</table>\n`;

const F = 'Entire Facility';
const GFA = 1000;

function html(): string {
  const parts = [
    '<p>Report:<b> NAMEHOLDERMONTHLYSUMMARY CLIMATEZONE 5A</b></p>',
    tbl(`Input Verification and Results Summary_${F}_General`, [['', 'Value'], ['Program Version and Build', 'EnergyPlus, Version 22.1.0'], ['Weather File', 'Test TMY3']]),
    tbl(`Annual Building Utility Performance Summary_${F}_Building Area`, [['', 'Area [m2]'], ['Total Building Area', GFA]]),
    tbl(`Input Verification and Results Summary_${F}_Window-Wall Ratio`, [
      ['', 'Total', 'North (315 to 45 deg)', 'East (45 to 135 deg)', 'South (135 to 225 deg)', 'West (225 to 315 deg)'],
      ['Gross Wall Area [m2]', 400, 120, 80, 120, 80],
      ['Window Opening Area [m2]', 100, 40, 10, 40, 10],
    ]),
    tbl(`Envelope Summary_${F}_Opaque Exterior`, [
      ['', 'Construction', 'Reflectance', 'U-Factor with Film [W/m2-K]', 'U-Factor no Film [W/m2-K]', 'Gross Area [m2]', 'Net Area [m2]', 'Azimuth [deg]', 'Tilt [deg]', 'Cardinal Direction'],
      ['W1', 'WALL', '0.30', '0.500', '0.6', 200, 150, '0.00', '90.00', 'N'],
      ['W2', 'WALL', '0.30', '1.000', '1.1', 200, 150, '180.00', '90.00', 'S'],
      ['R1', 'ROOF', '0.30', '0.200', '0.21', 500, 500, '0.00', '0.00', ''],
      ['G1', 'FLOOR', '1.00', '0.300', '0.31', 500, 500, '0.00', '180.00', ''],
    ]),
    tbl(`Envelope Summary_${F}_Exterior Fenestration`, [
      ['', 'Construction', 'Glass U-Factor [W/m2-K]', 'Glass SHGC', 'Assembly U-Factor [W/m2-K]', 'Assembly SHGC', 'Area of Multiplied Openings [m2]', 'Tilt [deg]'],
      ['WIN1', 'G', '2.000', '0.40', '', '', 100, '90.00'],
      ['SKY1', 'S', '3.000', '0.50', '2.800', '0.45', 5, '0.00'],
      ['Total or Average', '', '', '', '', '', 105, ''],
    ]),
    tbl(`Input Verification and Results Summary_${F}_Zone Summary`, [
      ['', 'Area [m2]', 'Part of Total Floor Area (Y/N)', 'Lighting [W/m2]', 'People [m2 per person]', 'Plug and Process [W/m2]'],
      ['ZONE_A', 600, 'Yes', 8, 10, 5],
      ['ZONE_B', 400, 'Yes', 8, 20, 5],
      ['PLENUM', 500, 'No', 0, '', 0],
      ['Total', GFA, '', '8.0000', '12.50', '5.0000'],
    ]),
    tbl(`Outdoor Air Details_${F}_Total Outdoor Air by Zone`, [['', 'Infiltration [m3]'], ['Total Facility', '0.315360E+07']]),
    tbl(`AirLoopSystemComponentLoadsMonthly_AHU_Custom Monthly Report`, [
      ['', 'AIR SYSTEM HEAT EXCHANGER TOTAL HEATING ENERGY [J]', 'AIR SYSTEM HEAT EXCHANGER TOTAL COOLING ENERGY [J]'],
      ['Annual Sum or Average', '0.00', '0.00'],
    ]),
    tbl(`Equipment Summary_${F}_Heating Coils`, [
      ['', 'Type', 'Design Coil Load [W]', 'Nominal Total Capacity [W]', 'Nominal Efficiency [W/W]'],
      ['FURNACE', 'Coil:Heating:Fuel', '', 30000, '0.80'],
      ['REHEAT', 'Coil:Heating:Electric', '', 10000, '1.00'],
    ]),
    tbl(`Equipment Summary_${F}_Cooling Coils`, [
      ['', 'Type', 'Design Coil Load [W]', 'Nominal Total Capacity [W]', 'Nominal Efficiency [W/W]'],
      ['DX1', 'Coil:Cooling:DX:TwoSpeed', '', 30000, '3.00'],
      ['DX2', 'Coil:Cooling:DX:TwoSpeed', '', 10000, '4.00'],
    ]),
    tbl(`Equipment Summary_${F}_Central Plant`, [['', 'Type'], ['None', '']]),
    tbl(`Equipment Summary_${F}_Service Water Heating`, [['', 'Type', 'Input [W]', 'Thermal Efficiency [W/W]'], ['WH', 'WaterHeater:Mixed', 10000, '0.80']]),
    tbl(`Annual Building Utility Performance Summary_${F}_End Uses`, [
      ['', 'Electricity [GJ]', 'Natural Gas [GJ]'],
      ['Heating', '10.00', '100.00'],
      ['Cooling', '20.00', '0.00'],
      ['Water Systems', '0.00', '30.00'],
    ]),
    tbl(`CoilReportMonthly_FURNACE_Custom Monthly Report`, [
      ['', 'HEATING COIL HEATING ENERGY [J]', 'COOLING COIL TOTAL COOLING ENERGY []'],
      ['January', '0.100000E+12', '0.00'],
      ['Annual Sum or Average', '0.720000E+11', '0.00'],
    ]),
    tbl(`CoilReportMonthly_REHEAT_Custom Monthly Report`, [['', 'HEATING COIL HEATING ENERGY [J]'], ['Annual Sum or Average', '0.360000E+11']]),
    tbl(`CoilReportMonthly_DX1_Custom Monthly Report`, [
      ['', 'HEATING COIL HEATING ENERGY []', 'COOLING COIL TOTAL COOLING ENERGY [J]', 'COOLING COIL SENSIBLE COOLING ENERGY [J]'],
      ['Annual Sum or Average', '0.00', '0.180000E+12', '0.144000E+12'],
    ]),
    tbl(`WaterHeaterReportMonthly_WH_Custom Monthly Report`, [['', 'WATER HEATER USE SIDE HEAT TRANSFER ENERGY [J]'], ['Annual Sum or Average', '-0.180000E+11']]),
    tbl(`HVAC Sizing Summary_${F}_Zone Sensible Heating`, [['', 'User Design Load [W]'], ['ZONE_A', 20000], ['ZONE_B', 10000], ['PLENUM', 999]]),
    tbl(`HVAC Sizing Summary_${F}_Zone Sensible Cooling`, [['', 'User Design Load [W]'], ['ZONE_A', 25000], ['ZONE_B', 5000]]),
    tbl(`Climatic Data Summary_${F}_SizingPeriod:DesignDay`, [
      ['', 'Maximum Dry Bulb [C]', 'Daily Temperature Range [deltaC]'],
      ['TEST ANN HTG 99.6% CONDNS DB', '-16.30', '0.00'],
      ['TEST ANN CLG .4% CONDNS DB=&gt;MWB', '30.30', '9.30'],
    ]),
  ];
  return `<html><body>\n${parts.join('\n')}</body></html>`;
}

const IDF = `
  Construction:FfactorGroundFloor,
    Perim_Floor,             !- Name
    0.9,                     !- F-Factor {W/m-K}
    300,                     !- Area {m2}
    100;                     !- PerimeterExposed {m}

  Construction:FfactorGroundFloor,
    Core_Floor,  !- Name
    0.9, 200, 0;

  DesignSpecification:OutdoorAir,
    SZ DSOA Zone_A,          !- Name
    Flow/Area,               !- Outdoor Air Method
    ,                        !- Outdoor Air Flow per Person {m3/s-person}
    0.0005,                  !- Outdoor Air Flow per Zone Floor Area {m3/s-m2}
    ;                        !- Outdoor Air Flow per Zone {m3/s}

  DesignSpecification:OutdoorAir,
    SZ DSOA Zone_B, Sum, 0.01, 0.0003, ;

  Sizing:Parameters,
    1.2,                     !- Heating Sizing Factor
    1.2,                     !- Cooling Sizing Factor
    6;

  Sizing:System,
    AHU, Sensible, autosize, 0.3, 7, 0.008, 12.8, 0.008, 12.8, 40;
`;

describe('reading the EnergyPlus output', () => {
  it('keys every table by its FullName and decodes the cells', () => {
    const t = htmTables(html());
    expect(t.has(`Annual Building Utility Performance Summary_${F}_Building Area`)).toBe(true);
    const days = records(table(t, `Climatic Data Summary_${F}_SizingPeriod:DesignDay`));
    expect(days[1]!.name).toBe('TEST ANN CLG .4% CONDNS DB=>MWB');
    expect(() => table(t, 'No such table')).toThrow(/no table/);
  });

  it('reads EnergyPlus numbers, E-notation included, and blank as NaN', () => {
    expect(num('0.196009E+12')).toBe(1.96009e11);
    expect(num('  243.18')).toBe(243.18);
    expect(num('')).toBeNaN();
  });

  it('reads IDF objects by class, comments stripped', () => {
    const slabs = idfObjects(IDF, 'construction:ffactorgroundfloor');
    expect(slabs).toEqual([
      ['Perim_Floor', '0.9', '300', '100'],
      ['Core_Floor', '0.9', '200', '0'],
    ]);
  });
});

describe('the published facts', () => {
  const f = publishedFacts('OfficeMedium', 'Buffalo', html(), IDF);

  it('reads the zone, area, storeys and slab', () => {
    expect(f.zone).toBe('5A');
    expect(f.gfa).toBe(GFA);
    expect(f.storeys).toBe(2);
    expect(f.exposedPerimeter).toBe(100);
    expect(f.slabF).toBeCloseTo(0.9, 12);
  });

  it('area-weights U, keeps windows and skylights apart, and prefers the assembly values', () => {
    expect(f.uWall).toBeCloseTo(0.75, 12);
    expect(f.uRoof).toBeCloseTo(0.2, 12);
    expect(f.uGround).toBeCloseTo(0.3, 12);
    expect(f.uWindow).toBeCloseTo(2, 12);
    expect(f.shgc).toBeCloseTo(0.4, 12);
    expect(f.skylightArea).toBe(5);
  });

  it('takes outdoor air zone by zone over counted floors only', () => {
    // Zone A 600 m² × 0.5 L/s·m²; zone B (Sum) 400 m² × 0.3 + 20 people × 10 L/s.
    expect(f.outdoorAirPerArea).toBeCloseTo((600 * 0.0005 + 400 * 0.0003 + 20 * 0.01) / GFA, 12);
    expect(f.sizing.zoneHeatingDesign).toBe(30_000);
  });

  it('weights efficiencies by capacity', () => {
    expect(f.efficiency.fuelHeating).toBeCloseTo(0.8, 12);
    expect(f.efficiency.electricHeating).toBeCloseTo(1, 12);
    expect(f.efficiency.coolingCop).toBeCloseTo((30 * 3 + 10 * 4) / 40, 12);
    expect(f.efficiency.waterHeater).toBeCloseTo(0.8, 12);
    expect(f.sizing.heatingFactor).toBe(1.2);
    expect(f.supplyAirC).toBe(12.8);
  });

  it('converts delivered heat, J → kWh per m², from the annual row only', () => {
    const d = pnnlDelivered(f);
    expect(d.heating).toBeCloseTo((0.72e11 + 0.36e11) / 3.6e6 / GFA, 9);
    expect(d.cooling).toBeCloseTo(0.18e12 / 3.6e6 / GFA, 9);
    expect(d.dhw).toBeCloseTo(0.18e11 / 3.6e6 / GFA, 9);
  });

  it('converts energy in at the published efficiencies', () => {
    const e = pnnlFuelTimesEfficiency(f);
    const kwh = (gj: number) => (gj * 1e9) / 3.6e6 / GFA;
    expect(e.heating).toBeCloseTo(kwh(100 * 0.8 + 10 * 1), 9);
    expect(e.cooling).toBeCloseTo(kwh(20 * 3.25), 9);
    expect(e.dhw).toBeCloseTo(kwh(30 * 0.8), 9);
  });
});

describe('the prototype as the tool’s input', () => {
  const f = publishedFacts('OfficeMedium', 'Buffalo', html(), IDF);
  const defaults = typeDefaults('office-large', f.zone).params;
  const { input } = toolCase(f, defaults, 'published');
  const s = surfaces(input.geometry);

  it('keeps the gross wall, the perimeter and every face’s window area exact', () => {
    expect(ORIENTATIONS.reduce((a, o) => a + s.wallGross[o], 0)).toBeCloseTo(400, 9);
    expect(s.perimeterLength).toBeCloseTo(f.exposedPerimeter, 9);
    for (const o of ORIENTATIONS) expect(s.window[o]).toBeCloseTo(f.windowArea[o], 9);
    expect(s.roof).toBeCloseTo(GFA / 2, 9);
  });

  it('sets leakage so the tool’s constant infiltration equals PNNL’s annual mean', () => {
    const flow = toolInfiltrationFlow(input.leakage75, 400 + s.roof);
    expect(flow * 8760 * 3600).toBeCloseTo(f.infiltrationAnnualM3, 3);
  });

  it('replaces gains with the published values, or leaves the type’s own', () => {
    expect(input.mix[0]!.lighting.density).toBe(8);
    expect(input.mix[0]!.equipment.density).toBe(5);
    expect(input.mix[0]!.occupancy.areaPerPerson).toBe(12.5);
    expect(input.mix[0]!.ventilation.perArea).toBeCloseTo(f.outdoorAirPerArea, 12);
    const own = toolCase(f, defaults, 'tool').input;
    expect(own.mix[0]!.lighting.density).toBe(defaults.lighting.density);
    expect(input.envelope.uWall).toBe(f.uWall);
    expect(input.envelope.slabEdgeF).toBe(f.slabF);
  });
});
