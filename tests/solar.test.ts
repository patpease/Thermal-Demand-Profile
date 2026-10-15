import { describe, expect, it } from 'vitest';

import { cosIncidenceVertical, diffuseRatioVertical, horizontalIrradiance, sunPosition, verticalIrradiance, windowSolar } from '../src/engine/solar';

const DEG = 180 / Math.PI;

describe('sun position (ASHRAE Fundamentals Ch. 14)', () => {
  it('at the equinox the noon altitude is 90° − latitude, and the sun is due south', () => {
    // Day 80 (21 March), on the standard meridian, at apparent solar noon.
    const lat = 42;
    let best = { alt: -90, east: 0, north: 0 };
    for (let t = 11; t <= 13; t += 0.01) {
      const s = sunPosition(80, t, lat, -75, -5);
      if (s.altitude * DEG > best.alt) best = { alt: s.altitude * DEG, east: s.east, north: s.north };
    }
    expect(best.alt).toBeCloseTo(90 - lat, 0);
    expect(Math.abs(best.east)).toBeLessThan(0.01);
    expect(best.north).toBeLessThan(0);
  });

  it('is below the horizon at local midnight and rises in the east', () => {
    expect(sunPosition(172, 0.5, 42, -71, -5).up).toBeLessThan(0);
    const morning = sunPosition(172, 8, 42, -71, -5);
    expect(morning.up).toBeGreaterThan(0);
    expect(morning.east).toBeGreaterThan(0);
  });

  it('puts the morning sun on the east wall and none on the west', () => {
    const s = sunPosition(172, 8, 42, -71, -5);
    expect(cosIncidenceVertical(s, 90)).toBeGreaterThan(0);
    expect(verticalIrradiance(s, 270, 800, 100, 500).beam).toBe(0);
  });

  it('uses the Ch. 14 vertical diffuse ratio, floored at 0.45', () => {
    expect(diffuseRatioVertical(1)).toBeCloseTo(1.3, 9);
    expect(diffuseRatioVertical(-1)).toBe(0.45);
  });

  it('gives a roof no ground reflection, and glazing F_w × SHGC', () => {
    const s = sunPosition(172, 12, 42, -71, -5);
    const roof = horizontalIrradiance(s, 800, 100);
    expect(roof.diffuse).toBe(100);
    expect(windowSolar({ beam: 500, diffuse: 100, cosTheta: 1 }, 0.4)).toBeCloseTo(0.4 * 0.9 * 600, 9);
  });
});
