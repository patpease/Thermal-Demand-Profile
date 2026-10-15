/**
 * Every sentence the tool says. Components import from here and nowhere else,
 * so editing the prose never means touching a component.
 *
 * Scope and limitations appear ONLY on the Learn tab (PLAN §1). Nothing in
 * HEADER or FOOTER may carry them; tests/shell.test.tsx checks the rendered
 * header and footer.
 */
export const HEADER = {
  tagline: 'Hourly heating, cooling and hot water demand for a year.',
  units: 'Units',
  theme: 'Toggle theme',
  share: 'Share link',
  api: 'API',
  exportCsv: 'Export 8760 CSV',
} as const;

export const FOOTER = {
  learn: 'Learn: method, scope and limitations',
  weather: 'Weather © Open-Meteo (ERA5), CC BY 4.0',
  licence: 'MIT',
} as const;

export const TABS = {
  label: 'Results',
  overview: 'Overview',
  year: 'Year',
  design: 'Design days',
  typical: 'Typical days',
  frequency: 'Frequency',
  monthly: 'Monthly',
  table: 'Table',
  learn: 'Learn',
} as const;

export type TabId = Exclude<keyof typeof TABS, 'label'>;

/** What an unbuilt tab says until its phase lands. */
export const TAB_PENDING = 'This view arrives with the charts.';

export const LEARN_COPY = {
  heading: 'Method, sources, scope and limitations',
  sourcesHeading: 'Sources',
  buildingHeading: 'This building’s numbers',
  envelope: 'Envelope',
  surface: 'Surface',
  area: 'Area',
  u: 'U',
  ua: 'U·A',
  heatingDesign: 'Heating design day, by term',
  term: 'Term',
  load: 'Load',
  peaks: 'Design-day and coincident peaks',
  designDay: 'Design day',
  coincident: 'Coincident peak (8760)',
  heating: 'Heating',
  cooling: 'Cooling',
  awaitingTables: 'Awaiting ASHRAE Ch. 18 RTF tables',
  walls: 'Walls (opaque)',
  windows: 'Windows',
  roof: 'Roof',
  ground: 'Ground floor',
} as const;

/** Human names for the terms, shared by the Learn tables and (phase 07) chart legends. */
export const TERM_LABELS = {
  walls: 'Walls',
  windows: 'Windows',
  roof: 'Roof',
  ground: 'Ground',
  infiltration: 'Infiltration',
  ventilation: 'Ventilation',
  'outdoor-air': 'Outdoor air (coil)',
  solar: 'Solar',
  people: 'People',
  lighting: 'Lighting',
  equipment: 'Equipment',
  interzone: 'Between zones',
  latent: 'Latent',
} as const;
