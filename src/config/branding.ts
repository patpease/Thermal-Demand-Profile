/**
 * Branding — the single source of truth, mirroring the siblings'
 * `config/branding.ts` so the suite stays in step.
 */
export const APP_VERSION = '0.0.1';

export const BRAND = {
  /** The parent identity, shown as an endorsement above the product name. */
  organisation: 'Pease Studio',
  organisationUrl: 'https://peasestudio.com/',
  appName: 'Thermal Demand Profile Studio',
  /**
   * The mark in brand/mark.ts is a phase 00 stand-in drawn from the year
   * chart. True until the owner picks a mark; a test reads it.
   */
  markIsPlaceholder: true,
  /**
   * Where the tool lives. Moves with the custom-domain route in wrangler.jsonc,
   * which is the only address: workers.dev is switched off.
   */
  host: 'thermaldemand.peasestudio.com',
  repo: 'https://github.com/patpease/Thermal-Demand-Profile',
} as const;
