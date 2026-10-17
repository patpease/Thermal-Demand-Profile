/**
 * `npm run check:rts-example`: the engine's RTS pieces against ASHRAE
 * Fundamentals (2021) Ch. 18's single-room example, printed side by side.
 * The pass/fail lines are tests/rtsExample.test.ts; this shows the numbers.
 */
import { clearSky, designDryBulbs, extraterrestrial } from '../src/engine/rts/clearSky.ts';
import { periodic } from '../src/engine/rts/cooling.ts';
import { sunPosition, verticalIrradiance } from '../src/engine/solar.ts';
import { LIGHTING, SITE, T31, T33A, T33B, T35, TAUS, WALL, JULY_DB, INDOOR_F } from '../tests/fixtures/ch18Example.ts';

const W_PER_M2 = 3.15459; // per Btu/h·ft²
const pct = (s: number[]) => s.map((v) => v / 100);
const r = (v: number) => (Math.round(v * 10) / 10).toFixed(1).padStart(7);
const rows = (title: string, cols: Record<string, (number | null)[]>) => {
  console.log(`\n${title}\n hour ${Object.keys(cols).map((k) => k.padStart(7)).join('')}`);
  for (let h = 0; h < 24; h++) console.log(` ${String(h + 1).padStart(4)} ${Object.values(cols).map((c) => (c[h] == null ? '      —' : r(c[h]!))).join('')}`);
};
const maxGap = (a: number[], b: (number | null)[]) => Math.max(...a.map((v, i) => (b[i] == null ? 0 : Math.abs(v - b[i]!))));

// Lighting: 43% convective now, 57% through the RTS.
const light = (k: number[]) => { const rad = periodic(LIGHTING.gain.map((q) => q * LIGHTING.radiantFraction), k); return LIGHTING.gain.map((q, h) => q * (1 - LIGHTING.radiantFraction) + rad[h]!); };
const lightN = light(pct(T31.nonsolar)), lightS = light(pct(T31.solar));
rows('Part 1, lighting load (Btu/h)', { page: LIGHTING.load, nonsolar: lightN, solar: lightS });

// Wall, on the page's own heat input: CTS, then 46% radiant through the nonsolar RTS.
const gain = periodic(T33B.heatInput, pct(T31.cts));
const wallLoad = (g: number[]) => { const rad = periodic(g.map((q) => q * 0.46), pct(T31.nonsolar)); return g.map((q, h) => 0.54 * q + rad[h]!); };
rows('Part 2, wall heat gain and load on the page\'s heat input (Btu/h)', { 'gain pg': T33B.heatGain, gain, 'load pg': T33B.load, load: wallLoad(gain) });

// Window, on the page's own gains.
const beamLoad = periodic(T35.beamGain, pct(T31.solar));
const other = T35.diffuseGain.map((d, h) => d + T35.conductionGain[h]!);
const otherLoad = (k: number[]) => { const rad = periodic(other.map((q) => q * T35.radiantFraction), k); return other.map((q, h) => q * (1 - T35.radiantFraction) + rad[h]!); };
rows('Part 3, window loads on the page\'s gains (Btu/h)', { 'beam pg': T35.beamLoad, beam: beamLoad, 'dif+c pg': T35.otherLoad, nonsolar: otherLoad(pct(T31.nonsolar)), solar: otherLoad(pct(T31.solar)) });

// The engine's sun and sky, evaluated at the clock hour as the example does.
const sun = (clock: number) => sunPosition(SITE.dayOfYear, clock, SITE.latitude, SITE.longitude, SITE.standardOffsetHours);
const solarAt = (clock: number) => {
  const s = sun(clock);
  const sky = clearSky(SITE.dayOfYear, s.altitude, TAUS);
  const ghi = sky.dni * Math.max(0, s.up) + sky.dhi;
  const irr = verticalIrradiance(s, WALL.azimuth, sky.dni, sky.dhi, ghi);
  return { alt: (s.altitude * 180) / Math.PI, dni: sky.dni / W_PER_M2, dhi: sky.dhi / W_PER_M2, beam: irr.beam / W_PER_M2, ground: (ghi * 0.1) / W_PER_M2, diffuse: irr.diffuse / W_PER_M2 };
};
const at = Array.from({ length: 24 }, (_, h) => solarAt(h + 1));
rows('Sun and sky at the clock hour (Btu/h·ft², degrees)', {
  'alt pg': T33A.altitude, alt: at.map((x) => x.alt), 'Eb pg': T33A.beamNormal, Eb: at.map((x) => x.dni),
  'Etb pg': T33A.surfaceBeam, Etb: at.map((x) => x.beam), 'Ed pg': T33A.diffuseHorizontal, Ed: at.map((x) => x.dhi),
  'sky pg': T33A.skyDiffuse, sky: at.map((x) => x.diffuse - x.ground), 'gnd pg': T33A.groundDiffuse, gnd: at.map((x) => x.ground),
});

// The wall end to end: engine sun and sky → sol-air → heat input → CTS → RTS.
const wallEnd = (clockOf: (h: number) => number) => {
  const solAir = JULY_DB.map((t, h) => { const x = solarAt(clockOf(h)); return t + WALL.alphaOverHo * (x.beam + x.diffuse); });
  const input = solAir.map((t) => WALL.u * WALL.areaFt2 * (t - INDOOR_F));
  return { solAir, load: wallLoad(periodic(input, pct(T31.cts))) };
};
const atHour = wallEnd((h) => h + 1), atMid = wallEnd((h) => h + 0.5);
rows('Part 2 end to end: sol-air °F and wall load Btu/h', { 'sa pg': T33B.solAir, sa: atHour.solAir, 'load pg': T33B.load, load: atHour.load, 'load h−½': atMid.load });

console.log(`\nDry bulbs: designDryBulbs(91.6, 20.2) vs Table 29 July, max gap ${maxGap(designDryBulbs(91.6, 20.2), JULY_DB).toFixed(2)} °F`);
console.log(`Hour 15 window beam, SHGC(θ) 0.400 (page) vs 0.49 × 0.9 = ${(0.49 * 0.9).toFixed(3)} (engine): ${(40 * 122.1 * 0.4).toFixed(0)} vs ${(40 * at[14]!.beam * 0.441).toFixed(0)} Btu/h`);

// The 2021 chapter's sky diffuse on a tilted surface (shown in the example,
// Ch. 14): E_d,d = E_d [AI·R_b + (1 − AI)(1 + cos Σ)/2], AI = E_b/E_o, R_b = cos θ / sin β.
const sky2021 = (clock: number) => {
  const s = sun(clock);
  if (s.up <= 0) return 0;
  const sky = clearSky(SITE.dayOfYear, s.altitude, TAUS);
  const irr = verticalIrradiance(s, WALL.azimuth, sky.dni, sky.dhi, 0);
  const ai = sky.dni / extraterrestrial(SITE.dayOfYear);
  const rb = Math.max(0, irr.cosTheta) / s.up;
  return (sky.dhi * (ai * rb + (1 - ai) * 0.5)) / W_PER_M2;
};
const wall2021 = (() => {
  const solAir = JULY_DB.map((t, h) => { const x = solarAt(h + 1); return t + WALL.alphaOverHo * (x.beam + x.ground + sky2021(h + 1)); });
  return wallLoad(periodic(solAir.map((t) => WALL.u * WALL.areaFt2 * (t - INDOOR_F)), pct(T31.cts)));
})();
rows('Sky diffuse on the wall, 2021 model, and the wall load it gives', { 'sky pg': T33A.skyDiffuse, sky2021: Array.from({ length: 24 }, (_, h) => sky2021(h + 1)), 'load pg': T33B.load, load2021: wall2021 });
