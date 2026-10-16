/**
 * The shell: header, the input rail, the headline tiles and the results
 * tabs, footer. Laid out after docs/mockups/png/desktop-workbench.png. The
 * charts (phase 07) fill the tabs; Learn is live from phase 04.
 */
import { useState } from 'react';

import { BRAND } from '../config/branding';
import { FOOTER, HEADER, RAIL, TAB_PENDING, TABS, TILES } from '../config/copy';
import type { TabId } from '../config/copy';
import { DEFAULT_UNITS } from '../model/units';
import type { UnitSystem } from '../model/units';
import { fieldLabel, InputRail } from './InputRail';
import { LearnPanel } from './LearnPanel';
import { Results } from './Results';
import { Mark } from './Mark';
import { browserServices } from './services';
import type { Services } from './services';
import { ThemeIcon } from './ThemeIcon';
import { Tiles } from './Tiles';
import { useTheme } from './theme';
import { useWorkspace } from './useWorkspace';
import type { Workspace } from './useWorkspace';

const TAB_ORDER: readonly TabId[] = ['overview', 'year', 'design', 'typical', 'frequency', 'monthly', 'table', 'learn'];

/** What the results say while there is nothing to show yet. */
function RunStatus({ w }: { w: Workspace }) {
  const { run, resolution, project, weather } = w;
  if (run.status === 'error') return <p className="run-status">{TILES.failed(run.message ?? '')}</p>;
  if (run.status === 'running' && !run.result) return <p className="run-status">{TILES.running}</p>;
  if (run.status === 'done') return null;
  const needed = resolution.blocking.map((k) => fieldLabel(k, project));
  return (
    <p className="run-status">
      {TILES.waiting}
      {needed.length > 0 && ` ${TILES.missingList(needed.join(', '))}`}
      {weather.status !== 'ready' && weather.status !== 'loading' && ` ${RAIL.needLocation}`}
    </p>
  );
}

export function App({ services = browserServices }: { services?: Services }) {
  const w = useWorkspace(services);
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

      <div className="workbench">
        <InputRail w={w} units={units} />
        <main className="results">
          {w.run.result ? <Tiles m={w.run.result.metrics} coolingDesign={w.run.result.design.cooling !== null} units={units} /> : null}
          <RunStatus w={w} />
          {w.run.result && w.run.ms !== null && w.weather.year && <p className="run-meta">{TILES.ranOn(w.weather.year.label, w.run.ms.toFixed(0))}</p>}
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
          <div className={tab !== 'learn' && w.run.result ? 'tab-panel tab-panel-results' : 'tab-panel'} role="tabpanel" id="tab-panel" aria-labelledby={`tab-${tab}`}>
            {tab === 'learn' ? (
              <LearnPanel units={units} building={w.run.result && w.run.input ? { input: w.run.input, ...w.run.result } : undefined} />
            ) : w.run.result ? (
              <Results tab={tab} w={w} units={units} />
            ) : (
              <p className="empty">{TAB_PENDING}</p>
            )}
          </div>
        </main>
      </div>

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
