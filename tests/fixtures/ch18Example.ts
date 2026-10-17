/**
 * ASHRAE Handbook—Fundamentals (2021), Ch. 18 §9.1, the single-room
 * detailed cooling load example: office 215B, July 21, Example City
 * (Atlanta: 33.64° N, 84.43° W, Eastern). Transcribed from the owner's copy
 * (17 Oct 2026) as printed, IP, hour LABELS 1–24 (index 0 = hour 1), so
 * each array can be proofread against its column. Test data, not a default.
 */

export const SITE = { latitude: 33.64, longitude: -84.43, standardOffsetHours: -5, dayOfYear: 202 } as const;
/** Table 32. */
export const TAUS = { taub: 0.515, taud: 2.066 } as const;
export const INDOOR_F = 75;
/** Spandrel wall facing 60° west of south: azimuth 240° from north. */
export const WALL = { azimuth: 240, areaFt2: 60, u: 0.049, alphaOverHo: 0.3 } as const;
/** Window 60° west of south: 40 ft², U 0.56, SHGC 0.49 (glazing 5d). */
export const WINDOW = { azimuth: 240, areaFt2: 40, u: 0.56, shgc: 0.49 } as const;

/** Table 29, July 5% dry bulb, °F. */
export const JULY_DB = [73.8, 73.0, 72.4, 71.8, 71.4, 71.8, 73.2, 76.7, 80.5, 83.9, 87.0, 89.0, 90.6, 91.6, 91.6, 90.4, 88.8, 86.8, 83.7, 81.5, 79.7, 77.9, 76.5, 75.0];

/** Table 31, %: nonsolar and solar RTS, zone type 8; CTS wall type 2. Index = hours ago. */
export const T31 = {
  nonsolar: [49, 17, 9, 5, 3, 2, 2, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 0, 0, 0, 0],
  solar: [54, 16, 8, 4, 3, 2, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 0, 0, 0, 0, 0],
  cts: [2.5, 31.6, 37.1, 18.1, 6.9, 2.5, 0.9, 0.3, 0.1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
};

/** Table 30, lighting: heat gain (e) and total cooling load (j), Btu/h. Hour 2's printed total, 24, disagrees with its own 0 + 26. */
export const LIGHTING = {
  gain: [0, 0, 0, 0, 0, 0, 375, 375, 375, 375, 375, 375, 375, 375, 375, 375, 375, 375, 0, 0, 0, 0, 0, 0],
  radiantFraction: 0.57,
  load: [26, 24, 21, 19, 17, 15, 290, 322, 337, 343, 347, 349, 349, 351, 354, 356, 358, 360, 86, 53, 38, 32, 28, 24],
  radiantLoad: [26, 26, 21, 19, 17, 15, 128, 160, 175, 182, 186, 188, 188, 190, 193, 195, 197, 199, 86, 53, 38, 32, 28, 24],
};

/** Table 33A, the wall's solar (Btu/h·ft², degrees). null where the page prints "—". */
export const T33A = {
  altitude: [-36, -33, -27, -19, -9, 2, 14, 26, 39, 51, 63, 73, 76, 69, 57.5, 45, 33, 20, 8, -3, -14, -23, -30, -35],
  beamNormal: [0, 0, 0, 0, 0, 7.0, 103.4, 167.5, 204.6, 227.0, 240.3, 247.0, 248.4, 244.5, 234.9, 217.7, 189.2, 141.4, 57.8, 0, 0, 0, 0, 0],
  incidence: [null, null, null, null, null, 172.8, 159.9, 146.3, 132.7, 119.2, 105.9, 93.0, 80.5, 68.9, 58.69, 50.6, 45.8, 45.5, 49.6, null, null, null, null, null],
  surfaceBeam: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 40.8, 87.8, 122.1, 138.2, 131.8, 99.2, 37.5, 0, 0, 0, 0, 0],
  diffuseHorizontal: [0, 0, 0, 0, 0, 6.2, 22.8, 33.7, 41.4, 46.7, 50.2, 52.1, 52.5, 51.4, 48.7, 44.4, 38.1, 29.0, 15.8, 0, 0, 0, 0, 0],
  skyDiffuse: [0, 0, 0, 0, 0, 3.1, 8.6, 10.1, 10.6, 10.7, 10.7, 10.7, 16.0, 22.2, 27.5, 31.3, 32.6, 29.3, 16.5, 0, 0, 0, 0, 0],
  groundDiffuse: [0, 0, 0, 0, 0, 0.7, 4.8, 10.8, 16.9, 22.3, 26.5, 28.9, 29.4, 27.9, 24.7, 19.9, 14.0, 7.8, 2.4, 0, 0, 0, 0, 0],
  total: [0, 0, 0, 0, 0, 3.7, 13.4, 20.9, 27.5, 33.1, 37.2, 39.6, 86.2, 138.0, 174.3, 189.4, 178.4, 136.3, 56.4, 0, 0, 0, 0, 0],
};

/**
 * Table 33B, the wall: sol-air (d), heat input (f), heat gain (g), cooling
 * load (l). Hour 24 is off the owner's page: its f (0) and g (13) are read
 * from the worked sums in the text; its sol-air is the 75.0 °F dry bulb; l is null.
 */
export const T33B = {
  solAir: [73.8, 73.0, 72.4, 71.8, 71.4, 72.9, 77.2, 83.0, 88.8, 93.8, 98.2, 100.9, 116.5, 133.0, 143.9, 147.2, 142.3, 127.7, 100.6, 81.5, 79.7, 77.9, 76.5, 75.0],
  heatInput: [-4, -6, -8, -9, -11, -6, 7, 23, 40, 55, 68, 76, 122, 171, 203, 212, 198, 155, 75, 19, 14, 9, 4, 0],
  heatGain: [6, 1, -3, -5, -7, -9, -8, -2, 9, 23, 39, 53, 66, 88, 124, 162, 189, 198, 182, 139, 84, 44, 23, 13],
  load: [15, 9, 5, 3, 0, -1, -1, 3, 11, 23, 36, 49, 60, 79, 109, 143, 169, 180, 172, 138, 92, 56, 35, null] as (number | null)[],
};

/** Table 35, the window without blinds or overhang, Btu/h. */
export const T35 = {
  beamGain: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 278, 1123, 1953, 2411, 2371, 1787, 659, 0, 0, 0, 0, 0],
  beamLoad: [106, 106, 106, 106, 106, 106, 106, 103, 92, 72, 48, 24, 156, 651, 1257, 1716, 1876, 1655, 1012, 469, 277, 185, 137, 112],
  diffuseGain: [0, 0, 0, 0, 0, 61, 219, 343, 452, 542, 610, 649, 744, 823, 856, 839, 764, 609, 310, 0, 0, 0, 0, 0],
  conductionGain: [-27, -45, -58, -72, -81, -72, -40, 38, 123, 199, 269, 314, 349, 372, 372, 345, 309, 264, 195, 146, 105, 65, 34, 0],
  /** Diffuse + conduction cooling load (m). */
  otherLoad: [34, 15, -1, -16, -29, 20, 169, 339, 509, 661, 789, 875, 994, 1093, 1138, 1117, 1036, 876, 573, 258, 187, 134, 96, 58],
  radiantFraction: 0.46,
  total: [140, 121, 105, 89, 77, 126, 275, 443, 601, 733, 838, 900, 1150, 1744, 2395, 2833, 2912, 2531, 1584, 727, 464, 319, 233, 171],
  /** Hour 15, from the text: SHGC(58.7°) interpolated in Ch. 15 Table 10, and ⟨SHGC⟩_D. */
  shgcBeam15: 0.4,
  shgcDiffuse: 0.41,
};
