/**
 * The API page (PLAN §9): sample curl and batch JSON, a live request with a
 * CSV preview, the MCP setup and tool list, the run fields, and the key
 * panel — requests today of 100 and the reset time. Same shell, tokens and
 * mark as the tool; one unit system on screen at a time (rule 2).
 */
import { useState } from 'react';

import { DHW_SUPPLY_FIELD, ENVELOPE_FIELDS, GAIN_FIELDS, GEOMETRY_FIELDS } from '../api/fields';
import type { NumberField } from '../api/fields';
import { TOOLS } from '../api/mcp';
import { BRAND } from '../config/branding';
import { API_PAGE as P, HEADER } from '../config/copy';
import { download } from '../io/download';
import { apiRun } from '../io/apiRun';
import { EXAMPLE_PROJECT } from '../model/project';
import { DEFAULT_UNITS, LABELS } from '../model/units';
import type { UnitSystem } from '../model/units';
import { Mark } from './Mark';
import { ThemeIcon } from './ThemeIcon';
import { useTheme } from './theme';

const REQUIRED = new Set(['gfa', 'storeys', 'floor_to_floor', 'wwr', 'u_wall', 'u_window', 'u_roof', 'u_ground', 'shgc']);

const sample = (units: UnitSystem) => {
  const body = apiRun(
    EXAMPLE_PROJECT,
    { label: 'Boston, Massachusetts, United States', latitude: 42.36, longitude: -71.06, kind: 'geocoded', county: null },
    { mode: 'current', year: null, file: null },
    units,
    'bos-office',
  );
  return JSON.stringify(body, (_, v) => (typeof v === 'number' ? Number(v.toPrecision(6)) : v), 2);
};

const resetTime = (iso: string) => new Date(iso).toISOString().slice(11, 16) + ' UTC';

export function ApiPage() {
  const theme = useTheme();
  const next = theme.resolved === 'dark' ? 'light' : 'dark';
  const [units, setUnits] = useState<UnitSystem>(DEFAULT_UNITS);
  const [key, setKey] = useState('');
  const [fresh, setFresh] = useState(false);
  const [status, setStatus] = useState<string | null>(null);
  const [usage, setUsage] = useState<string | null>(null);
  const [body, setBody] = useState(() => sample(DEFAULT_UNITS));
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{ csv: string; rows: number } | null>(null);
  const [copied, setCopied] = useState<string | null>(null);
  const origin = typeof window === 'undefined' ? `https://${BRAND.host}` : window.location.origin;

  const copy = async (what: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(what);
      setTimeout(() => setCopied(null), 1500);
    } catch {
      setCopied(null);
    }
  };

  const mint = async () => {
    setBusy(true);
    setStatus(P.gettingKey);
    const r = await fetch('/api/v1/keys', { method: 'POST' });
    const j = (await r.json()) as { key?: string; message?: string };
    setBusy(false);
    if (j.key) {
      setKey(j.key);
      setFresh(true);
      setStatus(null);
      setUsage(null);
    } else setStatus(j.message ?? `${r.status}`);
  };

  const check = async () => {
    const r = await fetch('/api/v1/usage', { headers: { Authorization: `Bearer ${key.trim()}` } });
    const j = (await r.json()) as { used?: number; limit?: number; resetAt?: string; message?: string };
    setUsage(j.used !== undefined && j.limit !== undefined && j.resetAt ? P.usage(j.used, j.limit, resetTime(j.resetAt)) : (j.message ?? `${r.status}`));
  };

  const run = async () => {
    if (!key.trim()) return setStatus(P.needKey);
    setBusy(true);
    setStatus(P.running);
    setResult(null);
    try {
      const r = await fetch('/api/v1/profiles', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${key.trim()}` }, body });
      if (r.headers.get('Content-Type')?.includes('text/csv')) {
        const csv = await r.text();
        setResult({ csv, rows: csv.split('\n').filter((l) => l && !l.startsWith('#')).length - 1 });
        setStatus(null);
      } else {
        const j = (await r.json()) as { message?: string; errors?: { id: string; message: string }[] };
        setStatus([j.message, ...(j.errors ?? []).map((e) => `${e.id}: ${e.message}`)].filter(Boolean).join(' '));
      }
      await check();
    } catch (e) {
      setStatus(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  const curl = `curl -sS --compressed ${origin}/api/v1/profiles \\
  -H "Authorization: Bearer ${key.trim() || 'tdp_…'}" \\
  -H "Content-Type: application/json" \\
  -d @run.json -o profiles.csv`;
  const mcpConfig = JSON.stringify({ mcpServers: { 'thermal-demand': { type: 'http', url: `${origin}/mcp`, headers: { Authorization: `Bearer ${key.trim() || 'tdp_…'}` } } } }, null, 2);
  const fieldRows = (fields: readonly NumberField[], prefix = '') =>
    fields.map((f) => (
      <tr key={prefix + f.name}>
        <th scope="row">
          <code>{prefix + f.name}</code>
        </th>
        <td>{f.quantity ? LABELS[units][f.quantity] : f.name === 'wwr' || f.name === 'shgc' ? 'fraction' : ''}</td>
        <td>{REQUIRED.has(f.name) ? P.yes : ''}</td>
        <td>{f.description}</td>
      </tr>
    ));

  return (
    <div className="app api-page">
      <header className="app-header">
        <div className="brand">
          <Mark />
          <div className="brand-text">
            <a className="eyebrow eyebrow-link" href="/">
              {P.back}
            </a>
            <div className="title-row">
              <h1>{BRAND.appName}</h1>
              <span className="status-tag">{HEADER.status}</span>
            </div>
            <p className="tagline">{P.title}</p>
          </div>
        </div>
        <div className="header-actions">
          <div className="segmented" role="group" aria-label={HEADER.units}>
            {(['IP', 'SI'] as const).map((u) => (
              <button
                key={u}
                type="button"
                aria-pressed={units === u}
                onClick={() => {
                  setUnits(u);
                  setBody(sample(u));
                }}
              >
                {u}
              </button>
            ))}
          </div>
          <button type="button" className="btn btn-icon" aria-label={HEADER.theme} onClick={() => theme.setPreference(next)}>
            <ThemeIcon name={next === 'dark' ? 'moon' : 'sun'} />
          </button>
        </div>
      </header>

      <main className="api-main">
        <p className="api-lead">{P.lead}</p>

        <section className="chart-card" aria-labelledby="key-h">
          <h2 id="key-h" className="chart-title display">
            {P.keyHeading}
          </h2>
          <p className="chart-subtitle">{P.keyLead}</p>
          <div className="api-row">
            <button type="button" className="btn btn-primary" disabled={busy} onClick={() => void mint()}>
              {P.getKey}
            </button>
          </div>
          <label className="field-label" htmlFor="api-key">
            {fresh ? P.yourKey : P.pasteKey}
          </label>
          <div className="api-row">
            <input id="api-key" className="field-input api-key" value={key} onChange={(e) => (setKey(e.target.value), setFresh(false))} autoComplete="off" spellCheck={false} />
            <button type="button" className="btn" disabled={!key} onClick={() => void copy('key', key)}>
              {copied === 'key' ? P.copied : P.copy}
            </button>
            <button type="button" className="btn" disabled={!key} onClick={() => void check()}>
              {P.checkUsage}
            </button>
          </div>
          {usage && (
            <p className="note" role="status">
              {usage}
            </p>
          )}
        </section>

        <section className="chart-card" aria-labelledby="run-h">
          <h2 id="run-h" className="chart-title display">
            {P.runHeading}
          </h2>
          <p className="chart-subtitle">{P.runLead}</p>
          <textarea className="api-code" aria-label={P.runHeading} value={body} rows={18} spellCheck={false} onChange={(e) => setBody(e.target.value)} />
          <div className="api-row">
            <button type="button" className="btn btn-primary" disabled={busy} onClick={() => void run()}>
              {busy ? P.running : P.run}
            </button>
            {result && (
              <button type="button" className="btn" onClick={() => download(new Blob([result.csv], { type: 'text/csv' }), 'thermal-demand-profiles.csv')}>
                {P.download}
              </button>
            )}
          </div>
          {status && (
            <p className="note" role="status">
              {status}
            </p>
          )}
          {result && (
            <>
              <p className="note">{P.preview(result.rows)}</p>
              <pre className="api-code api-preview">{result.csv.split('\n').slice(0, 16).join('\n')}</pre>
            </>
          )}
        </section>

        <section className="chart-card" aria-labelledby="curl-h">
          <h2 id="curl-h" className="chart-title display">
            {P.curlHeading}
          </h2>
          <pre className="api-code">{curl}</pre>
          <h3 className="api-h3">{P.routesHeading}</h3>
          <table className="summary-table api-table">
            <tbody>
              {P.routes.map(([route, what]) => (
                <tr key={route}>
                  <th scope="row">
                    <code>{route}</code>
                  </th>
                  <td className="summary-note">{what}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>

        <section className="chart-card" aria-labelledby="mcp-h">
          <h2 id="mcp-h" className="chart-title display">
            {P.mcpHeading}
          </h2>
          <p className="chart-subtitle">{P.mcpLead}</p>
          <pre className="api-code">{mcpConfig}</pre>
          <h3 className="api-h3">{P.toolsHeading}</h3>
          <ul className="api-list">
            {TOOLS.map((t) => (
              <li key={t.name}>
                <code>{t.name}</code> — {t.description}
              </li>
            ))}
          </ul>
        </section>

        <section className="chart-card" aria-labelledby="fields-h">
          <h2 id="fields-h" className="chart-title display">
            {P.fieldsHeading}
          </h2>
          <p className="chart-subtitle">{P.fieldsLead}</p>
          <div className="table-scroll">
            <table className="summary-table api-table">
              <thead>
                <tr>
                  <th scope="col">{P.field}</th>
                  <th scope="col">{P.unit}</th>
                  <th scope="col">{P.required}</th>
                  <th scope="col">{P.what}</th>
                </tr>
              </thead>
              <tbody>
                {fieldRows(Object.values(GEOMETRY_FIELDS))}
                {fieldRows(Object.values(ENVELOPE_FIELDS), 'envelope.')}
                {fieldRows([DHW_SUPPLY_FIELD])}
                {fieldRows(Object.values(GAIN_FIELDS), 'gains.<type>.')}
              </tbody>
            </table>
          </div>
        </section>

        <section className="chart-card" aria-labelledby="limits-h">
          <h2 id="limits-h" className="chart-title display">
            {P.limitsHeading}
          </h2>
          <ul className="api-list">
            {P.limits.map((l) => (
              <li key={l}>{l}</li>
            ))}
          </ul>
        </section>
      </main>
    </div>
  );
}
