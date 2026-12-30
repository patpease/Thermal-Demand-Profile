/**
 * The shell: header, the input rail, the headline tiles and the results
 * tabs, footer. Laid out after docs/mockups/png/desktop-workbench.png. The
 * charts (phase 07) fill the tabs; Learn is live from phase 04.
 */
import { useCallback, useEffect, useState } from 'react';

import { APP_VERSION, BRAND } from '../config/branding';
import { ACTIONS, FOOTER, HEADER, RAIL, TAB_PENDING, TABS, TILES } from '../config/copy';
import { readShare, SHARE_PARAM } from '../io/share';
import { buildingType } from '../model/buildingTypes';
import type { TabId } from '../config/copy';
import { DEFAULT_UNITS } from '../model/units';
import type { UnitSystem } from '../model/units';
import { withUnit } from '../model/units';
import { MenuButton, NoticeBar, useActions } from './Actions';
import type { Notice } from './Actions';
import { FeedbackButton } from './FeedbackForm';
import { fieldLabel, InputRail } from './InputRail';
import { InputSheet } from './InputSheet';
import { LearnPanel } from './LearnPanel';
import { StatsPanel } from './StatsPanel';
import { Results } from './Results';
import { Mark } from './Mark';
import { browserServices } from './services';
import type { Services } from './services';
import { ThemeIcon } from './ThemeIcon';
import { Tiles } from './Tiles';
import { useTheme } from './theme';
import { usePhone } from './usePhone';
import { useWorkspace } from './useWorkspace';
import type { Workspace } from './useWorkspace';

const TAB_ORDER: readonly TabId[] = ['overview', 'year', 'design', 'typical', 'frequency', 'monthly', 'table', 'stats'];

/** What the results area shows: a tab, or Learn (opened from the header, owner R1). */
type View = TabId | 'learn';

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
  const [tab, setTab] = useState<View>('overview');
  const theme = useTheme();
  const next = theme.resolved === 'dark' ? 'light' : 'dark';
  const phone = usePhone();
  const [sheet, setSheet] = useState(false);
  const [notice, setNotice] = useState<Notice | null>(null);
  const closeNotice = useCallback(() => setNotice(null), []);
  const closeSheet = useCallback(() => setSheet(false), []);
  const actions = useActions(w, units, setNotice);

  // A share link opens its building, once, on arrival.
  const { applyShared } = w;
  useEffect(() => {
    const hash = window.location.hash;
    if (!hash.startsWith(`#${SHARE_PARAM}=`)) return;
    const s = readShare(hash);
    if (!s) return setNotice({ text: ACTIONS.sharedRefused });
    applyShared(s);
    setUnits(s.units);
    setNotice({ text: s.weather.mode === 'file' && s.weather.file ? ACTIONS.sharedFile(s.weather.file) : ACTIONS.sharedOpened });
  }, [applyShared]);

  const exportItems = [
    { label: ACTIONS.exportTotals, onSelect: () => actions.exportCsv(false) },
    { label: ACTIONS.exportComponents, onSelect: () => actions.exportCsv(true) },
  ];
  const shareButton = (
    <button type="button" className="btn" onClick={() => void actions.share()}>
      {ACTIONS.share}
    </button>
  );
  // The phone's one-line summary of the building, above the tiles (phone-results.png).
  const summary = [
    w.project.mix.map((m) => `${buildingType(m.id).label} ${Math.round(m.pct)}%`).join(' · '),
    w.project.geometry.gfa !== null ? withUnit('area', w.project.geometry.gfa, units, 0) : null,
    w.place?.label.split(',').slice(0, 2).join(',') ?? null,
    w.weather.year?.label ?? null,
  ]
    .filter(Boolean)
    .join(' · ');

  return (
    <div className="app">
      <header className="app-header">
        <div className="brand">
          <Mark />
          <div className="brand-text">
            <a className="eyebrow eyebrow-link" href={BRAND.organisationUrl}>
              {BRAND.organisation}
            </a>
            <div className="title-row">
              <h1>{BRAND.appName}</h1>
              <span className="status-tag">{HEADER.status}</span>
            </div>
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
          <button type="button" id="learn-button" className="btn" aria-pressed={tab === 'learn'} aria-controls="tab-panel" onClick={() => setTab('learn')}>
            {HEADER.learn}
          </button>
          <FeedbackButton context={`v${APP_VERSION}, ${units} units`} />
          {!phone && (
            <>
              {shareButton}
              <MenuButton
                label={ACTIONS.api}
                items={[
                  { label: ACTIONS.apiRun, onSelect: () => void actions.copyApiRun() },
                  { label: ACTIONS.apiPage, onSelect: () => window.location.assign('/developers') },
                ]}
              />
              <MenuButton className="btn btn-primary" label={ACTIONS.export} disabled={!actions.ready} title={actions.ready ? undefined : ACTIONS.needRun} items={exportItems} />
            </>
          )}
        </div>
      </header>

      <NoticeBar notice={notice} onClose={closeNotice} />

      <div className="workbench">
        {!phone && <InputRail w={w} units={units} />}
        <main className="results">
          {phone && (
            <div className="phone-summary">
              <p>{summary || RAIL.needLocation}</p>
              <button type="button" className="btn" onClick={() => setSheet(true)}>
                {ACTIONS.inputs}
              </button>
            </div>
          )}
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
          <div
            className={tab !== 'learn' && tab !== 'stats' && w.run.result ? 'tab-panel tab-panel-results' : 'tab-panel'}
            role={tab === 'learn' ? 'region' : 'tabpanel'}
            id="tab-panel"
            aria-labelledby={tab === 'learn' ? 'learn-button' : `tab-${tab}`}
          >
            {tab === 'learn' ? (
              <LearnPanel units={units} />
            ) : tab === 'stats' && w.run.result && w.run.input ? (
              <StatsPanel b={{ input: w.run.input, ...w.run.result }} units={units} />
            ) : w.run.result && tab !== 'stats' ? (
              <Results tab={tab} w={w} units={units} />
            ) : (
              <p className="empty">{TAB_PENDING}</p>
            )}
          </div>
        </main>
      </div>

      {phone && (
        <div className="phone-bar">
          {shareButton}
          <MenuButton className="btn btn-primary" label={ACTIONS.export} disabled={!actions.ready} items={exportItems} />
        </div>
      )}
      {phone && sheet && <InputSheet w={w} units={units} onClose={closeSheet} />}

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
