/**
 * The shell (phase 00): header, an empty workbench, footer. Laid out after
 * docs/mockups/png/desktop-workbench.png. The input rail and the results pane
 * fill in from phase 04 on.
 */
import { useState } from 'react';

import { BRAND } from '../config/branding';
import { FOOTER, HEADER, SHELL } from '../config/copy';
import { Mark } from './Mark';
import { ThemeIcon } from './ThemeIcon';
import { useTheme } from './theme';

export type Units = 'IP' | 'SI';

export function App() {
  // Default display is IP (PLAN D5). Canonical SI underneath, always.
  const [units, setUnits] = useState<Units>('IP');
  const theme = useTheme();
  const next = theme.resolved === 'dark' ? 'light' : 'dark';

  return (
    <div className="app">
      <header className="app-header">
        <div className="brand">
          <Mark />
          <div className="brand-text">
            <a className="eyebrow eyebrow-link" href={BRAND.organisationUrl}>
              {BRAND.organisation}
            </a>
            <h1>{BRAND.appName}</h1>
            <p className="tagline">{HEADER.tagline}</p>
          </div>
        </div>
        <div className="header-actions">
          <div className="segmented" role="group" aria-label={HEADER.units}>
            {(['IP', 'SI'] as const).map((u) => (
              <button key={u} type="button" aria-pressed={units === u} onClick={() => setUnits(u)}>
                {u}
              </button>
            ))}
          </div>
          <button type="button" className="btn btn-icon" aria-label={HEADER.theme} onClick={() => theme.setPreference(next)}>
            <ThemeIcon name={next === 'dark' ? 'moon' : 'sun'} />
          </button>
          <button type="button" className="btn" disabled>
            {HEADER.share}
          </button>
          <button type="button" className="btn" disabled>
            {HEADER.api}
          </button>
          <button type="button" className="btn btn-primary" disabled>
            {HEADER.exportCsv}
          </button>
        </div>
      </header>

      <main className="workbench">
        <p className="empty">{SHELL.empty}</p>
      </main>

      <footer className="app-footer">
        <a href="#learn">{FOOTER.learn}</a>
        <span>
          {FOOTER.weather} · {FOOTER.licence}
        </span>
      </footer>
    </div>
  );
}
