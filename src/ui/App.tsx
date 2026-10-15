/**
 * The shell: header, the results tabs, footer. Laid out after
 * docs/mockups/png/desktop-workbench.png. The input rail (phase 06) and the
 * charts (phase 07) fill the workbench; Learn is live from phase 04.
 */
import { useState } from 'react';

import { BRAND } from '../config/branding';
import { FOOTER, HEADER, TAB_PENDING, TABS } from '../config/copy';
import type { TabId } from '../config/copy';
import { DEFAULT_UNITS } from '../model/units';
import type { UnitSystem } from '../model/units';
import { LearnPanel } from './LearnPanel';
import { Mark } from './Mark';
import { ThemeIcon } from './ThemeIcon';
import { useTheme } from './theme';

const TAB_ORDER: readonly TabId[] = ['overview', 'year', 'design', 'typical', 'frequency', 'monthly', 'table', 'learn'];

export function App() {
  // Default display is IP (PLAN D5). Canonical SI underneath, always.
  const [units, setUnits] = useState<UnitSystem>(DEFAULT_UNITS);
  const [tab, setTab] = useState<TabId>('overview');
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
        <div className="tabs" role="tablist" aria-label={TABS.label}>
          {TAB_ORDER.map((id) => (
            <button
              key={id}
              type="button"
              role="tab"
              id={`tab-${id}`}
              aria-selected={tab === id}
              aria-controls="tab-panel"
              className="tab"
              onClick={() => setTab(id)}
            >
              {TABS[id]}
            </button>
          ))}
        </div>
        <div className="tab-panel" role="tabpanel" id="tab-panel" aria-labelledby={`tab-${tab}`}>
          {tab === 'learn' ? <LearnPanel units={units} /> : <p className="empty">{TAB_PENDING}</p>}
        </div>
      </main>

      <footer className="app-footer">
        <a
          href="#learn"
          onClick={(e) => {
            e.preventDefault();
            setTab('learn');
          }}
        >
          {FOOTER.learn}
        </a>
        <span>
          {FOOTER.weather} · {FOOTER.licence}
        </span>
      </footer>
    </div>
  );
}
