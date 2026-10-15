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

export const SHELL = {
  /** Phase 00 only: the workbench arrives with the engine and the input rail. */
  empty: 'The workbench is being built. Inputs and results arrive in the next phases.',
} as const;
