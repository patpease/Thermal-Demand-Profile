// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { encodeShare } from '../src/io/share';
import { EXAMPLE_PROJECT } from '../src/model/project';
import { App } from '../src/ui/App';
import { mainThreadEngine } from '../src/ui/services';
import type { Services } from '../src/ui/services';
import { boston2024 } from './helpers/fixtures';

const services: Services = {
  getJson: async () => {
    throw new Error('no network in tests');
  },
  loadSample: async () => boston2024(),
  createEngine: mainThreadEngine,
};

const media = (phone: boolean) => {
  window.matchMedia = ((query: string) => ({
    matches: phone && query.includes('max-width: 639'),
    media: query,
    addEventListener: () => {},
    removeEventListener: () => {},
  })) as unknown as typeof window.matchMedia;
};

let clip: string[] = [];
beforeEach(() => {
  clip = [];
  Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: vi.fn(async (t: string) => void clip.push(t)) } });
  window.history.replaceState(null, '', '/');
});
afterEach(() => cleanup());

describe('the phone layout (PLAN §9)', () => {
  it('puts the results first, inputs behind a button, Share and Export in a bar', () => {
    media(true);
    render(<App services={services} />);
    expect(screen.queryByRole('complementary', { name: 'Inputs' })).toBeNull();
    const bar = document.querySelector('.phone-bar')!;
    expect(within(bar as HTMLElement).getByRole('button', { name: 'Share link' })).toBeTruthy();
    expect(within(bar as HTMLElement).getByRole('button', { name: 'Export 8760 CSV' })).toBeTruthy();
    // The header does not repeat them.
    expect(within(document.querySelector('header')!).queryByRole('button', { name: 'Share link' })).toBeNull();
  });

  it('steps through the groups in a modal sheet and comes back', () => {
    media(true);
    render(<App services={services} />);
    fireEvent.click(screen.getByRole('button', { name: 'Inputs' }));
    const sheet = screen.getByRole('dialog', { name: 'Inputs' });
    expect(within(sheet).getByRole('heading', { name: /1 · Location/ })).toBeTruthy();
    fireEvent.click(within(sheet).getByRole('button', { name: 'Building ›' }));
    expect(within(sheet).getByRole('heading', { name: /2 · Building/ })).toBeTruthy();
    fireEvent.click(within(within(sheet).getByRole('navigation')).getByRole('button', { name: /^Geometry/ }));
    expect(within(sheet).getByLabelText('Gross floor area')).toBeTruthy();
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('ticks a step once its group is complete', async () => {
    media(true);
    render(<App services={services} />);
    fireEvent.click(screen.getByRole('button', { name: 'Inputs' }));
    fireEvent.click(screen.getByRole('button', { name: 'Try an example' }));
    await waitFor(() => expect(screen.getByRole('button', { name: /^Geometry ✓/ })).toBeTruthy());
  });
});

describe('share, API and export (phase 08)', () => {
  it('copies a share link that opens the same building', async () => {
    media(false);
    render(<App services={services} />);
    fireEvent.click(screen.getByRole('button', { name: 'Try an example' }));
    fireEvent.click(screen.getByRole('button', { name: 'Share link' }));
    await waitFor(() => expect(clip).toHaveLength(1));
    expect(clip[0]).toMatch(/#s=[A-Za-z0-9_-]+$/);
    expect(await screen.findByText('Link copied')).toBeTruthy();
    cleanup();
    window.history.replaceState(null, '', new URL(clip[0]!).hash);
    render(<App services={services} />);
    await waitFor(() => expect((screen.getByLabelText('Storeys') as HTMLInputElement).value).toBe('12'));
    expect(screen.getByText('Opened from a share link.')).toBeTruthy();
  });

  it('opens a shared link in its own units', async () => {
    media(false);
    const hash = `#s=${encodeShare({ project: EXAMPLE_PROJECT, place: null, weather: { mode: 'sample', year: null, file: null }, units: 'SI' })}`;
    window.history.replaceState(null, '', hash);
    render(<App services={services} />);
    await waitFor(() => expect(screen.getByRole('button', { name: 'SI' }).getAttribute('aria-pressed')).toBe('true'));
    expect((screen.getByLabelText('Gross floor area') as HTMLInputElement).value).toBe('23226'); // 250,000 ft² in m²
  });

  it('says so, and changes nothing, when a link cannot be read', () => {
    media(false);
    window.history.replaceState(null, '', '#s=garbage!!');
    render(<App services={services} />);
    expect(screen.getByText(/could not be read/)).toBeTruthy();
  });

  it('copies the page as an API run', async () => {
    media(false);
    render(<App services={services} />);
    fireEvent.click(screen.getByRole('button', { name: 'Try an example' }));
    fireEvent.click(screen.getByRole('button', { name: 'API' }));
    fireEvent.click(screen.getByRole('menuitem', { name: 'Copy this page as an API run' }));
    await waitFor(() => expect(clip).toHaveLength(1));
    const body = JSON.parse(clip[0]!);
    expect(body.units).toBe('IP');
    expect(body.runs[0].mix).toEqual({ 'office-large': 100 });
  });

  it('offers the CSV only once there is a run', async () => {
    media(false);
    render(<App services={services} />);
    expect((screen.getByRole('button', { name: 'Export 8760 CSV' }) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(screen.getByRole('button', { name: 'Try an example' }));
    await screen.findByRole('list', { name: 'Headline results' }, { timeout: 10_000 });
    const button = screen.getByRole('button', { name: 'Export 8760 CSV' }) as HTMLButtonElement;
    expect(button.disabled).toBe(false);
    fireEvent.click(button);
    expect(screen.getByRole('menuitem', { name: 'Totals and every load term' })).toBeTruthy();
  }, 20_000);
});
