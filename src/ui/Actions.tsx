/**
 * Share, API and Export: the header's actions on a desk, the sticky bar's on
 * a phone (PLAN §9). One implementation, two placements.
 *
 * The clipboard can refuse (an insecure context, a denied permission); then
 * the text is shown in a read-only box to copy by hand, never lost.
 */
import { useEffect, useId, useRef, useState } from 'react';

import { ACTIONS as A } from '../config/copy';
import { profileCsv } from '../engine/csv';
import { apiRun } from '../io/apiRun';
import { download, slug } from '../io/download';
import { shareUrl } from '../io/share';
import { shortSite } from '../model/project';
import type { UnitSystem } from '../model/units';
import type { Workspace } from './useWorkspace';

export interface Notice {
  readonly text: string;
  /** Text to copy by hand when the clipboard refused it. */
  readonly copy?: string;
}

async function copyText(text: string): Promise<boolean> {
  try {
    if (!navigator.clipboard) return false;
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}

export function useActions(w: Workspace, units: UnitSystem, notify: (n: Notice) => void) {
  const ready = w.run.status === 'done' && w.run.result !== null && w.run.input !== null && w.run.weather !== null;
  const share = async () => {
    const url = shareUrl(window.location.href, w.shared(units));
    window.history.replaceState(null, '', url);
    notify((await copyText(url)) ? { text: A.shareCopied } : { text: A.copyFallback, copy: url });
  };
  const copyApiRun = async () => {
    const text = JSON.stringify(apiRun(w.project, w.place, w.shared(units).weather, units), null, 2);
    notify((await copyText(text)) ? { text: A.apiCopied } : { text: A.copyFallback, copy: text });
  };
  const exportCsv = (components: boolean) => {
    const r = w.run;
    if (!r.result || !r.input || !r.weather) return;
    const site = w.place ? shortSite(w.place.label) : undefined;
    const text = profileCsv(r.input, r.weather, r.result.profile, r.result.design, r.result.metrics, { units, components, ...(site ? { site } : {}) });
    download(new Blob([text], { type: 'text/csv;charset=utf-8' }), `thermal-demand-${slug(site ?? r.weather.site.label)}-${units.toLowerCase()}${components ? '-components' : ''}.csv`);
  };
  return { ready, share, copyApiRun, exportCsv };
}

/** A button that opens a short menu of actions. */
export function MenuButton(props: { label: string; className?: string; disabled?: boolean; title?: string | undefined; items: readonly { label: string; onSelect: () => void }[] }) {
  const [open, setOpen] = useState(false);
  const id = useId();
  const root = useRef<HTMLDivElement>(null);
  const first = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!open) return;
    first.current?.focus();
    const close = (e: Event) => {
      if (e instanceof KeyboardEvent ? e.key === 'Escape' : !root.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('pointerdown', close);
    document.addEventListener('keydown', close);
    return () => {
      document.removeEventListener('pointerdown', close);
      document.removeEventListener('keydown', close);
    };
  }, [open]);
  return (
    <div className="menu" ref={root}>
      <button
        type="button"
        className={props.className ?? 'btn'}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? id : undefined}
        disabled={props.disabled}
        title={props.title}
        onClick={() => setOpen((o) => !o)}
      >
        {props.label}
      </button>
      {open && (
        <ul className="menu-list" role="menu" id={id}>
          {props.items.map((item, i) => (
            <li key={item.label} role="none">
              <button
                ref={i === 0 ? first : undefined}
                type="button"
                role="menuitem"
                onClick={() => {
                  setOpen(false);
                  item.onSelect();
                }}
              >
                {item.label}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/** The notice line: what an action did, or the text to copy by hand. */
export function NoticeBar({ notice, onClose }: { notice: Notice | null; onClose: () => void }) {
  useEffect(() => {
    if (!notice || notice.copy) return;
    const t = setTimeout(onClose, 2500);
    return () => clearTimeout(t);
  }, [notice, onClose]);
  return (
    <div className="notice" role="status" aria-live="polite">
      {notice && (
        <>
          <span>{notice.text}</span>
          {notice.copy && <textarea className="notice-copy" readOnly value={notice.copy} rows={4} onFocus={(e) => e.currentTarget.select()} />}
          {notice.copy && (
            <button type="button" className="btn btn-small" onClick={onClose}>
              {A.close}
            </button>
          )}
        </>
      )}
    </div>
  );
}
