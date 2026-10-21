import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { gunzipSync } from 'node:zlib';

import type { WeatherYear } from '@peasestudio/weather';

import { typeDefaults } from '../../src/model/defaults.ts';
import type { BuildingInput, TypeParams } from '../../src/model/types.ts';

const read = (name: string) => JSON.parse(gunzipSync(readFileSync(resolve(import.meta.dirname, '../fixtures', name))).toString('utf8'));

/** Boston 2024, ERA5 via Open-Meteo (CC BY 4.0), as the relay served it. */
export const boston2024 = (): WeatherYear => read('boston-2024.json.gz').year;

/** NLR AMY2018, Cook County IL — Thermal Network Studio's 5A calibration weather. */
export const amy2018Chicago = (): { temperatureTenthsC: number[]; ghiWm2: number[]; relativeHumidityPct: number[] } =>
  read('amy2018-5A.json.gz');

/**
 * A TEST FIXTURE, NOT A DEFAULT: the mockup's office, with envelope and latent
 * values stated here because no cited default exists for them yet (BACKLOG).
 * Changing these numbers moves the golden numbers in engine.test.ts.
 */
export function bostonOffice(mix?: TypeParams[]): BuildingInput {
  const office = typeDefaults('office-large', '5A').params;
  return {
    mix: mix ?? [{ ...office, occupancy: { ...office.occupancy, latentPerPerson: 55 } }],
    geometry: { gfa: 23_225.76, storeys: 12, floorToFloor: 3.96, wwr: 0.4, formFactor: 0.62 },
    envelope: { uWall: 0.36, uWindow: 2.0, uRoof: 0.18, uGround: 0.5, shgc: 0.38, slabEdgeF: null, wallColour: 'dark', roofColour: 'dark', wallConstruction: 'precast-concrete', roofConstruction: 'metal-deck' },
    leakage75: (0.4 * 0.0283168466) / 60 / 0.09290304,
    heatRecovery: 0,
    mass: 'medium',
    indoorRh: 50,
    dhwSupplyC: 60,
    supplyAirC: ((55 - 32) * 5) / 9,
    carpet: true,
  };
}
