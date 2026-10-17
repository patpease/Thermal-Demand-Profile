/**
 * ASHRAE Handbook—Fundamentals 2021, Ch. 18: the internal-gain tables,
 * transcribed by hand in the units the page prints (Btu/h, W/ft²) so they can be proofread against it. SI comes
 * out through the accessors (rule 1). Wired (owner, 17 Oct 2026): Table 1's
 * "Standing, light work; walking" row is every type's people default
 * (`PEOPLE_DEFAULT`), its radiant % and Table 3's linear pendant LED feed
 * the RTS (`engine/rts/tables.ts`). Tables 2, 11, 12 and 15 are reference
 * only in v1. `tests/ch18Gains.test.ts` checks what the page lets us check.
 */

const W_PER_BTUH = 0.29307107;
const FT2_PER_M2 = 10.7639104;

/** Table 1 — people. Btu/h; radiant % of sensible at low / high air velocity. */
export interface PeopleRow {
  readonly activity: string;
  readonly location: string;
  readonly totalAdultMale: number;
  /** Adjusted for the M/F/child mix; sensible + latent = this. */
  readonly totalAdjusted: number;
  readonly sensible: number;
  readonly latent: number;
  /**
   * "% sensible heat that is radiant", low V / high V — printed on four rows
   * only (the page spans each value over its neighbours; read as printed).
   */
  readonly radiantPct?: readonly [low: number, high: number];
}

export const TABLE_1_SOURCE = 'ASHRAE Handbook—Fundamentals (2021), Ch. 18, Table 1';

export const TABLE_1: readonly PeopleRow[] = [
  { activity: 'Seated at theater', location: 'Theater', totalAdultMale: 390, totalAdjusted: 350, sensible: 245, latent: 105, radiantPct: [60, 27] },
  { activity: 'Seated, very light work', location: 'Offices, hotels, apartments', totalAdultMale: 450, totalAdjusted: 400, sensible: 245, latent: 155 },
  { activity: 'Moderately active office work', location: 'Offices, hotels, apartments', totalAdultMale: 475, totalAdjusted: 450, sensible: 250, latent: 200 },
  { activity: 'Standing, light work; walking', location: 'Department store; retail store', totalAdultMale: 550, totalAdjusted: 450, sensible: 250, latent: 200, radiantPct: [58, 38] },
  { activity: 'Walking, standing', location: 'Drug store, bank', totalAdultMale: 550, totalAdjusted: 500, sensible: 250, latent: 250 },
  { activity: 'Sedentary work', location: 'Restaurant', totalAdultMale: 490, totalAdjusted: 550, sensible: 275, latent: 275 },
  { activity: 'Light bench work', location: 'Factory', totalAdultMale: 800, totalAdjusted: 750, sensible: 275, latent: 475 },
  { activity: 'Moderate dancing', location: 'Dance hall', totalAdultMale: 900, totalAdjusted: 850, sensible: 305, latent: 545, radiantPct: [49, 35] },
  { activity: 'Walking 3 mph; light machine work', location: 'Factory', totalAdultMale: 1000, totalAdjusted: 1000, sensible: 375, latent: 625 },
  { activity: 'Bowling', location: 'Bowling alley', totalAdultMale: 1500, totalAdjusted: 1450, sensible: 580, latent: 870 },
  { activity: 'Heavy work', location: 'Factory', totalAdultMale: 1500, totalAdjusted: 1450, sensible: 580, latent: 870, radiantPct: [54, 19] },
  { activity: 'Heavy machine work; lifting', location: 'Factory', totalAdultMale: 1600, totalAdjusted: 1600, sensible: 635, latent: 965 },
  { activity: 'Athletics', location: 'Gymnasium', totalAdultMale: 2000, totalAdjusted: 1800, sensible: 710, latent: 1090 },
];
/** Table 1 notes: values at 75 °F room dry bulb; at 80 °F sensible falls ~20%, latent rises by as much. Restaurant includes 60 Btu/h of food. */
export const TABLE_1_NOTES = [
  'Tabulated values are based on 75°F room dry-bulb temperature. For 80°F room dry bulb, total heat remains the same, but sensible heat values should be decreased by approximately 20%, and latent heat values increased accordingly.',
  'Adjusted heat gain assumes gain from an adult female is 85% of that for an adult male, and gain from a child is 75%.',
  'Restaurant: adjusted heat gain includes 60 Btu/h for food per individual (30 Btu/h sensible and 30 Btu/h latent).',
  'Bowling: one person per alley actually bowling, and all others as sitting (400 Btu/h) or standing or walking slowly (550 Btu/h).',
] as const;

/** The people default for every type (owner, 17 Oct 2026). */
export const PEOPLE_DEFAULT = TABLE_1.find((r) => r.activity === 'Standing, light work; walking')!;

/** A Table 1 row's sensible and latent heat per person, W. */
export const peopleW = (r: PeopleRow) => ({ sensible: r.sensible * W_PER_BTUH, latent: r.latent * W_PER_BTUH });

/** Table 2 — LPD by the space-by-space method (from 90.1-2019 Table 9.6.1). W/ft². */
export const TABLE_2_SOURCE = 'ASHRAE Handbook—Fundamentals (2021), Ch. 18, Table 2 (ASHRAE Standard 90.1-2019, Table 9.6.1)';

export const TABLE_2: Readonly<Record<string, Readonly<Record<string, number>>>> = {
  // Common space types
  'Atrium': { '<20 ft in height': 0.39, '≥20 ft and ≤40 ft in height': 0.48, '>40 ft in height': 0.6 },
  'Audience Seating Area': { 'Auditorium': 0.61, 'Gymnasium': 0.23, 'Motion picture theater': 0.27, 'Penitentiary': 0.67, 'Performing arts theater': 1.16, 'Religious building': 0.72, 'Sports arena': 0.33, 'All other audience seating areas': 0.23 },
  'Banking Activity Area': { '': 0.61 },
  'Classroom/Lecture Hall/Training Room': { 'Penitentiary': 0.89, 'All other classrooms/lecture halls/training rooms': 0.71 },
  'Conference/Meeting/Multipurpose Room': { '': 0.97 },
  'Confinement Cells': { '': 0.7 },
  'Copy/Print Room': { '': 0.31 },
  'Corridor': { 'Facility for visually impaired (and not used primarily by staff)': 0.71, 'Hospital': 0.71, 'All other corridors': 0.41 },
  'Courtroom': { '': 1.2 },
  'Computer Room': { '': 0.94 },
  'Dining Area': { 'Penitentiary': 0.42, 'Facility for visually impaired (and not used primarily by staff)': 1.27, 'Bar/lounge or leisure dining': 0.86, 'Cafeteria or fast food dining': 0.4, 'Family dining': 0.6, 'All other dining areas': 0.43 },
  'Electrical/Mechanical Room': { '': 0.43 },
  'Emergency Vehicle Garage': { '': 0.52 },
  'Food Preparation Area': { '': 1.09 },
  'Guest Room': { '': 0.41 },
  'Laboratory': { 'In or as classroom': 1.11, 'All other laboratories': 1.33 },
  'Laundry/Washing Area': { '': 0.53 },
  'Loading Dock, Interior': { '': 0.88 },
  'Lobby': { 'Facility for the visually impaired (and not used primarily by staff)': 1.69, 'Elevator': 0.65, 'Hotel': 0.51, 'Motion picture theater': 0.23, 'Performing arts theater': 1.25, 'All other lobbies': 0.84 },
  'Locker Room': { '': 0.52 },
  'Lounge/Breakroom': { 'Health care facility': 0.42, 'All other lounges/breakrooms': 0.59 },
  'Office': { 'Enclosed and ≤250 ft²': 0.74, 'Enclosed and >250 ft²': 0.66, 'Open plan': 0.61 },
  'Parking Area, Interior': { '': 0.15 },
  'Pharmacy Area': { '': 1.66 },
  'Restroom': { 'Facility for the visually impaired (and not used primarily by staff)': 1.26, 'All other restrooms': 0.63 },
  'Sales Area': { '': 1.05 },
  'Seating Area, General': { '': 0.23 },
  'Stairwell': { '': 0.49 },
  'Storage Room': { '<50 ft²': 0.51, '≥50 ft²': 0.38 },
  'Vehicular Maintenance Area': { '': 0.6 },
  'Workshop': { '': 1.26 },
  // Building-specific space types
  'Facility for Visually Impaired': { 'Chapel (used primarily by residents)': 0.7, 'Recreation room/common living room (and not used primarily by staff)': 1.77 },
  'Convention Center, Exhibit Space': { '': 0.61 },
  'Dormitory/Living Quarters': { '': 0.5 },
  'Fire Station, Sleeping Quarters': { '': 0.23 },
  'Gymnasium/Fitness Center': { 'Exercise area': 0.9, 'Playing area': 0.85 },
  'Health Care Facility': { 'Exam/treatment room': 1.4, 'Imaging room': 0.94, 'Medical supply room': 0.62, 'Nursery': 0.92, "Nurses' station": 1.17, 'Operating room': 2.26, 'Patient room': 0.68, 'Physical therapy room': 0.91, 'Recovery room': 1.25 },
  'Library': { 'Reading area': 0.96, 'Stacks': 1.18 },
  'Manufacturing Facility': { 'Detailed manufacturing area': 0.8, 'Equipment room': 0.76, 'Extra-high-bay area (>50 ft floor-to-ceiling height)': 1.42, 'High-bay area (25 to 50 ft floor-to-ceiling height)': 1.24, 'Low bay area (<25 ft floor-to-ceiling height)': 0.86 },
  'Museum': { 'General exhibition area': 0.31, 'Restoration room': 1.1 },
  'Performing Arts Theater, Dressing Room': { '': 0.41 },
  'Post Office, Sorting Area': { '': 0.76 },
  'Religious Buildings': { 'Fellowship hall': 0.54, 'Worship/pulpit/choir area': 0.85 },
  'Retail Facilities': { 'Dressing/fitting room': 0.51, 'Mall concourse': 0.82 },
  'Sports Arena, Playing Area': { 'Class I facility': 2.94, 'Class II facility': 2.01, 'Class III facility': 1.3, 'Class IV facility': 0.86 },
  'Transportation Facility': { 'Baggage/carousel area': 0.39, 'Airport concourse': 0.25, 'Ticket counter': 0.51 },
  'Warehouse—Storage Area': { 'Medium to bulky, palletized items': 0.33, 'Smaller, hand-carried items': 0.69 },
};
/** Table 2 footnote f: Electrical/Mechanical Room. */
export const TABLE_2_ELECTRICAL_NOTE =
  'An additional 0.52 W/ft² shall be allowed, provided that the additional lighting is controlled separately from the base allowance of 0.43 W/ft². The additional 0.52 W/ft² allowance shall not be used for any other purpose.';

/** W/ft² → W/m². */
export const perFt2ToPerM2 = (wPerFt2: number): number => wPerFt2 * FT2_PER_M2;

/** Table 3 — lighting heat gain: space fraction and radiative fraction, [low, high]. */
export const TABLE_3_SOURCE = 'ASHRAE Handbook—Fundamentals (2021), Ch. 18, Table 3 (Fisher and Chantrasrisalai 2006; Zhou et al. 2016)';

export interface LuminaireRow {
  readonly category: string;
  readonly spaceFraction: readonly [number, number];
  readonly radiativeFraction: readonly [number, number];
  readonly note: string;
}

export const TABLE_3: readonly LuminaireRow[] = [
  { category: 'Recessed fluorescent luminaire without lens', spaceFraction: [0.64, 0.74], radiativeFraction: [0.48, 0.68], note: 'Use middle values in most situations.' },
  { category: 'Recessed fluorescent luminaire with lens', spaceFraction: [0.4, 0.5], radiativeFraction: [0.61, 0.73], note: 'May adjust values in the same way as for recessed fluorescent luminaire without lens.' },
  { category: 'Downlight compact fluorescent luminaire', spaceFraction: [0.12, 0.24], radiativeFraction: [0.95, 1.0], note: 'Use middle or high values if detailed features are unknown.' },
  { category: 'Downlight incandescent luminaire', spaceFraction: [0.7, 0.8], radiativeFraction: [0.95, 1.0], note: 'Use middle values if lamp type is unknown.' },
  { category: 'Non-in-ceiling fluorescent luminaire', spaceFraction: [1.0, 1.0], radiativeFraction: [0.5, 0.57], note: 'Lower radiative value for surface-mounted, higher for pendant.' },
  { category: 'Recessed LED troffer partial aperture diffuser', spaceFraction: [0.49, 0.64], radiativeFraction: [0.37, 0.47], note: 'Use middle value in most cases.' },
  { category: 'Recessed LED troffer uniform diffuser', spaceFraction: [0.44, 0.66], radiativeFraction: [0.32, 0.41], note: 'Use middle value in most cases.' },
  { category: 'Recessed high-efficacy LED troffer', spaceFraction: [0.59, 0.59], radiativeFraction: [0.51, 0.51], note: '' },
  { category: 'Recessed LED downlight', spaceFraction: [0.4, 0.56], radiativeFraction: [0.15, 0.18], note: 'Use middle value in most cases.' },
  { category: 'Recessed LED retrofit kit 2×4', spaceFraction: [0.41, 0.53], radiativeFraction: [0.31, 0.42], note: 'Use middle value in most cases.' },
  { category: 'Recessed LED color tuning fixture', spaceFraction: [0.53, 0.56], radiativeFraction: [0.4, 0.42], note: 'Use middle value in most cases.' },
  { category: 'High-bay LED fixture', spaceFraction: [1.0, 1.0], radiativeFraction: [0.42, 0.51], note: 'Use middle value in most cases.' },
  { category: 'Linear pendant LED fixture', spaceFraction: [1.0, 1.0], radiativeFraction: [0.55, 0.6], note: 'Use middle value in most cases.' },
];

/** The middle of a Table 3 range, as the page's "use middle values" asks. */
export const middle = ([lo, hi]: readonly [number, number]): number => (lo + hi) / 2;

/** Table 11 — recommended load factors for offices, W/ft² (Bach and Sarfraz 2018). */
export const TABLE_11_SOURCE = 'ASHRAE Handbook—Fundamentals (2021), Ch. 18, Table 11 (Bach and Sarfraz 2018)';

export const TABLE_11: readonly { readonly use: string; readonly loadFactor: number; readonly description: string }[] = [
  { use: '100% laptop, docking station — light', loadFactor: 0.34, description: '167 ft²/workstation, all laptop docking station use, 1 printer per 10' },
  { use: '100% laptop, docking station — medium', loadFactor: 0.46, description: '125 ft²/workstation, all laptop docking station use, 1 printer per 10' },
  { use: '50% laptop, docking station — light', loadFactor: 0.44, description: '167 ft²/workstation, 50% laptop docking station/50% desktop, 1 printer per 10' },
  { use: '50% laptop, docking station — medium', loadFactor: 0.59, description: '125 ft²/workstation, 50% laptop docking station/50% desktop, 1 printer per 10' },
  { use: '100% desktop — light', loadFactor: 0.54, description: '167 ft²/workstation, all desktop use, 1 printer per 10' },
  { use: '100% desktop — medium', loadFactor: 0.72, description: '125 ft²/workstation, all desktop use, 1 printer per 10' },
  { use: '100% laptop, docking station — 2 screens', loadFactor: 0.69, description: '125 ft²/workstation, all laptop docking station use, 2 screens, 1 printer per 10' },
  { use: '100% desktop — 2 screens', loadFactor: 0.84, description: '125 ft²/workstation, all laptop use, 2 screens, 1 printer per 10' },
  { use: '100% desktop — 3 screens', loadFactor: 0.96, description: '125 ft²/workstation, all desktop use, 3 screens, 1 printer per 10' },
  { use: '100% desktop — heavy, 2 screens', loadFactor: 1.02, description: '85 ft²/workstation, all desktop use, 2 screens, 1 printer per 8' },
  { use: '100% desktop — heavy, 3 screens', loadFactor: 1.16, description: '85 ft²/workstation, all desktop use, 3 screens, 1 printer per 8' },
  { use: '100% laptop, docking station — full on, 2 screens', loadFactor: 1.14, description: '85 ft²/workstation, all laptop docking use, 2 screens, 1 printer per 8, no diversity' },
  { use: '100% desktop — full on, 2 screens', loadFactor: 1.33, description: '85 ft²/workstation, all desktop use, 2 screens, 1 printer per 8, no diversity' },
  { use: '100% desktop — full on, 3 screens', loadFactor: 1.53, description: '85 ft²/workstation, all desktop use, 3 screens, 1 printer per 8, no diversity' },
];
/** Table 11 footnote. */
export const TABLE_11_NOTE = 'Medium-office type monochrome printer is used for load factor calculator with 15-min peak power consumption of 142 W.';

/** Table 12 — diversity factor, % (Bach and Sarfraz 2017; the 2013 Handbook's column beside it). null = NA. */
export const TABLE_12_SOURCE = 'ASHRAE Handbook—Fundamentals (2021), Ch. 18, Table 12 (Bach and Sarfraz 2017)';

export const TABLE_12: readonly { readonly equipment: string; readonly diversityPct: number; readonly handbook2013Pct: number | null }[] = [
  { equipment: 'Desktop PC', diversityPct: 75, handbook2013Pct: 75 },
  { equipment: 'Laptop docking station', diversityPct: 70, handbook2013Pct: null },
  // Footnote b: insufficient RP-1742 data; based on the 2013 Handbook and Bach and Sarfraz's judgement.
  { equipment: 'Notebook computer', diversityPct: 75, handbook2013Pct: 75 },
  { equipment: 'Screen', diversityPct: 70, handbook2013Pct: 60 },
  { equipment: 'Printer', diversityPct: 45, handbook2013Pct: null },
];

/** Table 15 — solar absorptance of surfaces. A range is [low, high]. */
export const TABLE_15_SOURCE = 'ASHRAE Handbook—Fundamentals (2021), Ch. 18, Table 15 (Incropera and DeWitt 1990; Parker et al. 2000; Miller 1971)';

export const TABLE_15: readonly { readonly surface: string; readonly absorptance: number | readonly [number, number] }[] = [
  { surface: 'Brick, red (Purdue)', absorptance: 0.63 },
  { surface: 'Paint, red', absorptance: 0.63 },
  { surface: 'Paint, black, matte', absorptance: 0.94 },
  { surface: 'Paint, sandstone', absorptance: 0.5 },
  { surface: 'Paint, white acrylic', absorptance: 0.26 },
  { surface: 'Sheet metal, galvanized, new', absorptance: 0.65 },
  { surface: 'Sheet metal, galvanized, weathered', absorptance: 0.8 },
  { surface: 'Shingles, gray', absorptance: 0.82 },
  { surface: 'Shingles, brown', absorptance: 0.91 },
  { surface: 'Shingles, black', absorptance: 0.97 },
  { surface: 'Shingles, white', absorptance: 0.75 },
  { surface: 'Concrete', absorptance: [0.6, 0.83] },
];
