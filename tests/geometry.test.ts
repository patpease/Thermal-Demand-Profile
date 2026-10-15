import { describe, expect, it } from 'vitest';

import { GeometryError, PERIMETER_DEPTH_M, squarePlanFormFactor, surfaces } from '../src/engine/geometry';

const base = { gfa: 10_000, storeys: 4, floorToFloor: 4, wwr: 0.4, formFactor: 0.8 };

describe('geometry → surfaces (PLAN §4, D16)', () => {
  it('envelope = form factor × GFA; roof = ground = footprint; wall = the rest', () => {
    const s = surfaces(base);
    expect(s.envelope).toBe(8000);
    expect(s.roof).toBe(2500);
    expect(s.ground).toBe(2500);
    const wall = s.wallGross.N + s.wallGross.E + s.wallGross.S + s.wallGross.W;
    expect(wall).toBeCloseTo(3000, 9);
    expect(s.window.S).toBeCloseTo(0.4 * 750, 9);
    expect(s.wallOpaque.S + s.window.S).toBeCloseTo(s.wallGross.S, 9);
  });

  it('takes WWR per orientation', () => {
    const s = surfaces({ ...base, wwr: { N: 0.1, E: 0.2, S: 0.6, W: 0.3 } });
    expect(s.window.N).toBeCloseTo(75, 9);
    expect(s.window.S).toBeCloseTo(450, 9);
  });

  it('defaults the form factor from a square plan, and warns below a square plan’s wall', () => {
    const ff = squarePlanFormFactor(10_000, 4, 4);
    expect(surfaces({ ...base, formFactor: ff }).warnings).toEqual([]);
    expect(surfaces({ ...base, formFactor: ff * 0.9 }).warnings[0]).toMatch(/square plan/);
  });

  it('refuses a form factor that leaves no wall, and impossible inputs', () => {
    expect(() => surfaces({ ...base, formFactor: 0.5 })).toThrow(GeometryError);
    expect(() => surfaces({ ...base, storeys: 0 })).toThrow(GeometryError);
    expect(() => surfaces({ ...base, wwr: 1.2 })).toThrow(GeometryError);
  });

  it('rings a 15 ft perimeter zone inside the plan, and the rest is core', () => {
    const s = surfaces({ ...base, formFactor: squarePlanFormFactor(10_000, 4, 4) });
    const d = PERIMETER_DEPTH_M;
    expect(s.perimeterLength).toBeCloseTo(200, 9);
    // A square plan: a ring of depth d leaves a (side − 2d)² core per floor.
    const side = Math.sqrt(2500);
    expect(s.perimeterFloor).toBeCloseTo(10_000 - 4 * (side - 2 * d) ** 2, 1);
    expect(s.perimeterFloor + s.coreFloor).toBeCloseTo(10_000, 6);
    expect(s.interface).toBeCloseTo((s.perimeterLength - 8 * d) * 16, 1);
  });

  it('a plan narrower than two perimeter depths has no core', () => {
    // 10 × 10 m leaves a 0.86 m square inside a 4.57 m ring: a sliver, but
    // geometry. 8 × 8 m leaves nothing — P·d − 4d² alone said 1.3 m².
    const square = (side: number) => surfaces({ gfa: side * side, storeys: 1, floorToFloor: 3, wwr: 0.2, formFactor: squarePlanFormFactor(side * side, 1, 3) });
    expect(square(10).coreFloor).toBeCloseTo((10 - 2 * PERIMETER_DEPTH_M) ** 2, 6);
    const s = square(8);
    expect(s.coreFloor).toBe(0);
    expect(s.perimeterFloor).toBeCloseTo(64, 9);
    expect(s.interface).toBe(0);
  });

  it('a long thin plan has a long thin core', () => {
    // 100 × 20 m, one storey: wall from the true perimeter of 240 m.
    const s = surfaces({ gfa: 2000, storeys: 1, floorToFloor: 4, wwr: 0.3, formFactor: (2 * 2000 + 240 * 4) / 2000 });
    const d = PERIMETER_DEPTH_M;
    expect(s.coreFloor).toBeCloseTo((100 - 2 * d) * (20 - 2 * d), 6);
  });
});
