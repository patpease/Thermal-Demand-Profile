import { describe, expect, it } from 'vitest';

import { dewPointFromRh, humidityRatioFromRh, rhFromDewPoint, saturationPressure, standardPressure, wetBulb } from '@peasestudio/weather';

/**
 * ASHRAE Handbook—Fundamentals (2017), Chapter 1: the standard-atmosphere
 * and saturation-pressure tables, against the equations the chapter gives.
 */
describe('psychrometrics', () => {
  it('saturation pressure matches the Handbook table over water and over ice', () => {
    expect(saturationPressure(20)).toBeCloseTo(2339.2, 0);
    expect(saturationPressure(0)).toBeCloseTo(611.2, 0);
    expect(saturationPressure(40)).toBeCloseTo(7385, -1);
    expect(saturationPressure(-20)).toBeCloseTo(103.26, 1);
  });

  it('standard pressure matches the Handbook table', () => {
    expect(standardPressure(0)).toBeCloseTo(101325, 0);
    expect(standardPressure(1500)).toBeCloseTo(84556, -1);
  });

  it('a saturated hour has its wet bulb at its dry bulb', () => {
    for (const t of [-15, 0.5, 20, 35]) {
      const p = 101325;
      expect(wetBulb(t, humidityRatioFromRh(t, 100, p), p)).toBeCloseTo(t, 2);
    }
  });

  it('25 °C at 50% RH has a wet bulb of about 17.9 °C', () => {
    const p = 101325;
    expect(wetBulb(25, humidityRatioFromRh(25, 50, p), p)).toBeCloseTo(17.9, 1);
  });

  it('dew point and relative humidity are inverses', () => {
    for (const [t, rh] of [[-10, 70], [5, 40], [30, 85]] as const) {
      expect(rhFromDewPoint(t, dewPointFromRh(t, rh))).toBeCloseTo(rh, 4);
    }
  });
});
