/**
 * The engine's RTS against ASHRAE Fundamentals (2021) Ch. 18's single-room
 * example (§9.1). `npm run check:rts-example` prints every column side by
 * side. Each step is checked on the page's OWN inputs, so a gap names its
 * step; tolerances are the page's rounding (it prints whole Btu/h).
 */
import { describe, expect, it } from 'vitest';

import { exteriorRtf } from '../src/engine/rts/ch18';
import { clearSky, designDryBulbs, extraterrestrial } from '../src/engine/rts/clearSky';
import { periodic } from '../src/engine/rts/cooling';
import { sunPosition, verticalIrradiance } from '../src/engine/solar';
import { INDOOR_F, JULY_DB, LIGHTING, SITE, T31, T33A, T33B, T35, TAUS, WALL } from './fixtures/ch18Example';

const W_PER_M2 = 3.15459;
const pct = (s: readonly number[]) => s.map((v) => v / 100);
const gap = (a: readonly number[], b: readonly (number | null)[]) => Math.max(...a.map((v, i) => (b[i] == null ? 0 : Math.abs(v - b[i]!))));
const split = (gain: readonly number[], radiant: number, rtf: readonly number[]) => {
  const rad = periodic(gain.map((q) => q * radiant), rtf);
  return gain.map((q, h) => q * (1 - radiant) + rad[h]!);
};
const NONSOLAR = pct(T31.nonsolar);
const SOLAR = pct(T31.solar);

const sun = (clock: number) => sunPosition(SITE.dayOfYear, clock, SITE.latitude, SITE.longitude, SITE.standardOffsetHours);
/** The engine's sun and sky on the wall at a clock time, Btu/h·ft². */
function wallSun(clock: number) {
  const s = sun(clock);
  const sky = clearSky(SITE.dayOfYear, s.altitude, TAUS);
  const ghi = sky.dni * Math.max(0, s.up) + sky.dhi;
  const irr = verticalIrradiance(s, WALL.azimuth, sky.dni, sky.dhi, ghi);
  const ground = ghi * 0.1;
  // The 2021 chapter's sky diffuse (shown in the example): Ed[AI·Rb + (1 − AI)(1 + cos Σ)/2].
  const ai = sky.dni / extraterrestrial(SITE.dayOfYear);
  const sky2021 = s.up > 0 ? sky.dhi * (ai * (Math.max(0, irr.cosTheta) / s.up) + (1 - ai) * 0.5) : 0;
  const f = (w: number) => w / W_PER_M2;
  return { altitude: (s.altitude * 180) / Math.PI, dni: f(sky.dni), dhi: f(sky.dhi), beam: f(irr.beam), ground: f(ground), sky2017: f(irr.diffuse - ground), sky2021: f(sky2021) };
}
const HOURS = Array.from({ length: 24 }, (_, h) => wallSun(h + 1));
const wallLoad = (solAir: readonly number[]) =>
  split(periodic(solAir.map((t) => WALL.u * WALL.areaFt2 * (t - INDOOR_F)), pct(T31.cts)), 0.46, NONSOLAR);

describe('Ch. 18 example: the tables it uses', () => {
  it("Table 31's RTS are Table 19/20's medium, carpet, 50% glass columns as transcribed", () => {
    const t = exteriorRtf('medium', 'carpet', 50);
    expect(t.nonsolar).toEqual(NONSOLAR);
    expect(t.solar).toEqual(SOLAR);
    expect(T31.cts.reduce((a, b) => a + b, 0)).toBeCloseTo(100, 6);
  });

  it("the design-day profile reproduces Table 29's July dry bulbs", () => {
    expect(gap(designDryBulbs(91.6, 20.2), JULY_DB)).toBeLessThan(0.051); // the page prints 0.1 °F
  });
});

describe("Ch. 18 example: the method's arithmetic on the page's own gains", () => {
  it('CTS: wall heat gain from heat input, every hour within 1 Btu/h', () => {
    expect(gap(periodic(T33B.heatInput, pct(T31.cts)), T33B.heatGain)).toBeLessThan(1);
  });

  it('wall: 54/46 split and nonsolar RTS on the page\'s heat gain, within 1.5% of the peak load (2.4 Btu/h: the gains are printed whole)', () => {
    expect(gap(split(T33B.heatGain, 0.46, NONSOLAR), T33B.load)).toBeLessThan(0.015 * 180);
  });

  it('window beam: 100% radiant through the solar RTS, every hour within 1 Btu/h', () => {
    expect(gap(periodic(T35.beamGain, SOLAR), T35.beamLoad)).toBeLessThan(1);
  });

  it('lighting and window diffuse+conduction: the page\'s Tables 30 and 35 were run on the SOLAR RTS, not the nonsolar its text names', () => {
    const other = T35.diffuseGain.map((d, h) => d + T35.conductionGain[h]!);
    // Table 30's hour 2 total (24) disagrees with its own 0 + 26: compared on the radiant column there.
    const lightTotal = LIGHTING.load.map((v, h) => (h === 1 ? 26 : v));
    expect(gap(split(LIGHTING.gain, LIGHTING.radiantFraction, SOLAR), lightTotal)).toBeLessThan(2.5); // hour 24: 25.6 against 24
    expect(gap(split(other, T35.radiantFraction, SOLAR), T35.otherLoad)).toBeLessThan(3.2);
    // On the nonsolar RTS, as the text and Table 26 say, they sit up to 9 and 14 Btu/h away.
    expect(gap(split(LIGHTING.gain, LIGHTING.radiantFraction, NONSOLAR), lightTotal)).toBeGreaterThan(8);
    expect(gap(split(other, T35.radiantFraction, NONSOLAR), T35.otherLoad)).toBeGreaterThan(13);
  });
});

describe("Ch. 18 example: the engine's sun and sky (evaluated at the clock hour, as the page does)", () => {
  const up = HOURS.map((x, h) => ({ x, h })).filter(({ h }) => T33A.altitude[h]! > 15);

  it('solar altitude within 0.7° every hour (the page prints whole degrees; its AST runs 1.6 min behind its own formula)', () => {
    expect(gap(HOURS.map((x) => x.altitude), T33A.altitude)).toBeLessThan(0.7);
  });

  it('beam normal, horizontal diffuse, surface beam and ground diffuse within 2% with the sun above 15°', () => {
    for (const { x, h } of up) {
      expect(Math.abs(x.dni - T33A.beamNormal[h]!)).toBeLessThan(0.02 * T33A.beamNormal[h]!);
      expect(Math.abs(x.dhi - T33A.diffuseHorizontal[h]!)).toBeLessThan(0.02 * T33A.diffuseHorizontal[h]!);
      expect(Math.abs(x.beam - T33A.surfaceBeam[h]!)).toBeLessThan(Math.max(1.5, 0.02 * T33A.surfaceBeam[h]!));
      expect(Math.abs(x.ground - T33A.groundDiffuse[h]!)).toBeLessThan(Math.max(0.2, 0.02 * T33A.groundDiffuse[h]!));
    }
  });

  it('sky diffuse on the wall: the 2021 model matches within 0.7; the engine\'s 2017 Y ratio does not (42.0 against 27.5 at 3 PM)', () => {
    expect(gap(HOURS.map((x) => x.sky2021), T33A.skyDiffuse)).toBeLessThan(0.7);
    expect(HOURS[14]!.sky2017).toBeCloseTo(42.0, 0);
  });

  it('the wall end to end: within 1% of the 3 PM load on the 2021 sky, 11% over on the engine\'s', () => {
    const solAir = (sky: (x: (typeof HOURS)[number]) => number) => JULY_DB.map((t, h) => t + WALL.alphaOverHo * (HOURS[h]!.beam + HOURS[h]!.ground + sky(HOURS[h]!)));
    const with2021 = wallLoad(solAir((x) => x.sky2021));
    const with2017 = wallLoad(solAir((x) => x.sky2017));
    expect(Math.abs(with2021[14]! - 109)).toBeLessThan(1.09);
    expect(gap(with2021, T33B.load)).toBeLessThan(0.015 * 180);
    expect(with2017[14]! / 109).toBeCloseTo(1.115, 2);
  });
});
