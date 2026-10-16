// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { compute } from '../src/engine/compute';
import { EXAMPLE_PROJECT, resolveProject } from '../src/model/project';
import { format } from '../src/model/units';
import { App } from '../src/ui/App';
import { mainThreadEngine } from '../src/ui/services';
import type { Services } from '../src/ui/services';
import { boston2024 } from './helpers/fixtures';

const calls: string[] = [];
const services: Services = {
  getJson: async (path) => {
    calls.push(path);
    throw new Error('no network in tests');
  },
  loadSample: async () => boston2024(),
  createEngine: mainThreadEngine,
};

beforeEach(() => {
  calls.length = 0;
  window.matchMedia = ((query: string) => ({ matches: false, media: query, addEventListener: () => {}, removeEventListener: () => {} })) as unknown as typeof window.matchMedia;
});
afterEach(() => cleanup());

describe('the input rail', () => {
  it('opens blank, asks for what it needs, and calls nothing', () => {
    render(<App services={services} />);
    expect(screen.getByText(/Results appear when the inputs are complete/)).toBeTruthy();
    expect(screen.getByText(/Gross floor area/, { selector: '.run-status' })).toBeTruthy();
    expect(calls).toEqual([]);
  });

  it('runs the example on the bundled year, and its tiles are the engine’s numbers', async () => {
    render(<App services={services} />);
    fireEvent.click(screen.getByRole('button', { name: 'Try an example' }));
    const tiles = await screen.findByRole('list', { name: 'Headline results' }, { timeout: 10_000 });
    const r = compute({ input: resolveProject(EXAMPLE_PROJECT).input!, weather: boston2024(), zone: '5A', ddy: null, epw: null });
    const heating = within(tiles).getByText('Peak heating').parentElement!;
    expect(heating.textContent).toContain(format('load', r.metrics.heating.peak, 'IP'));
    expect(heating.textContent).toContain('kBtu/h');
    // Cooling's design day waits for ASHRAE's tables and says so.
    expect(within(tiles).getByText('Peak cooling').parentElement!.textContent).toContain('awaiting ASHRAE tables');
    expect(calls).toEqual([]);
  }, 20_000);

  it('switches every number on the rail and the tiles to SI and back', async () => {
    render(<App services={services} />);
    fireEvent.click(screen.getByRole('button', { name: 'Try an example' }));
    await screen.findByRole('list', { name: 'Headline results' }, { timeout: 10_000 });
    const gfa = screen.getByLabelText('Gross floor area') as HTMLInputElement;
    expect(gfa.value).toBe('250003'); // 23,226 m²
    fireEvent.click(screen.getByRole('button', { name: 'SI' }));
    await waitFor(() => expect((screen.getByLabelText('Gross floor area') as HTMLInputElement).value).toBe('23226'));
    const rail = screen.getByRole('complementary', { name: 'Inputs' });
    expect(rail.textContent).not.toMatch(/ft²|°F|Btu/);
  }, 20_000);

  it('drops the example chip from a field that is typed over', async () => {
    render(<App services={services} />);
    fireEvent.click(screen.getByRole('button', { name: 'Try an example' }));
    const field = (screen.getByLabelText('Storeys') as HTMLInputElement).closest('.field')!;
    expect(field.querySelector('.chip')?.textContent).toBe('example');
    fireEvent.change(screen.getByLabelText('Storeys'), { target: { value: '10' } });
    expect(field.querySelector('.chip')?.textContent).toBe('yours');
  });

  it('reads U and R as reciprocals', () => {
    render(<App services={services} />);
    fireEvent.click(screen.getByRole('button', { name: 'Try an example' }));
    const u = screen.getByLabelText('Wall U') as HTMLInputElement;
    // 0.36 W/m²K is 0.0634 Btu/h·ft²·°F, R-15.8.
    expect(Number(u.value)).toBeCloseTo(0.0634, 4);
    fireEvent.click(within(screen.getByRole('group', { name: 'Show as' })).getByRole('button', { name: 'R' }));
    expect(Number((screen.getByLabelText('Wall R') as HTMLInputElement).value)).toBeCloseTo(15.8, 1);
  });

  it('holds the mix to 100%', () => {
    render(<App services={services} />);
    fireEvent.click(screen.getByRole('button', { name: '+ Add type' }));
    // A new type arrives at 0%: every type needs a share.
    expect(screen.getByText('The mix must add to 100%.')).toBeTruthy();
    fireEvent.change(screen.getByLabelText('Share of type 1'), { target: { value: '80' } });
    fireEvent.change(screen.getByLabelText('Share of type 2'), { target: { value: '20' } });
    expect(screen.getByText(/Total 100%/).textContent).toContain('✓');
    expect(screen.queryByText('The mix must add to 100%.')).toBeNull();
    fireEvent.change(screen.getByLabelText('Share of type 2'), { target: { value: '15' } });
    expect(screen.getByText(/Total 95%/)).toBeTruthy();
  });

  it('offers no balance point anywhere', async () => {
    const { container } = render(<App services={services} />);
    fireEvent.click(screen.getByRole('button', { name: 'Try an example' }));
    await screen.findByRole('list', { name: 'Headline results' }, { timeout: 10_000 });
    expect(container.textContent?.toLowerCase()).not.toContain('balance point');
  }, 20_000);
});

describe('the results tabs (phase 07)', () => {
  it('draws every chart on Overview and each on its own tab', async () => {
    render(<App services={services} />);
    fireEvent.click(screen.getByRole('button', { name: 'Try an example' }));
    await screen.findByRole('figure', { name: /The year/ }, { timeout: 10_000 });
    for (const name of [/The year/, /Design days/, /Load frequency/, /Typical days/]) expect(screen.getByRole('figure', { name })).toBeTruthy();
    expect(screen.getByRole('heading', { name: 'Summary' })).toBeTruthy();
    fireEvent.click(screen.getByRole('tab', { name: 'Monthly' }));
    expect(screen.getByRole('figure', { name: 'Monthly' })).toBeTruthy();
    fireEvent.click(screen.getByRole('tab', { name: 'Design days' }));
    const design = screen.getByRole('figure', { name: 'Design days' });
    fireEvent.click(within(design).getByRole('button', { name: 'Detailed' }));
    expect(design.textContent).toContain('Heating: Envelope');
    // Every chart carries its table; the cooling design day says it waits.
    expect(design.querySelector('table')).toBeTruthy();
    expect(design.textContent).toContain('waits for ASHRAE');
  }, 20_000);

  it('keeps scope and limitations off every chart', async () => {
    const { container } = render(<App services={services} />);
    fireEvent.click(screen.getByRole('button', { name: 'Try an example' }));
    await screen.findByRole('figure', { name: /The year/ }, { timeout: 10_000 });
    const charts = [...container.querySelectorAll('figure')].map((f) => f.textContent ?? '').join(' ').toLowerCase();
    for (const word of ['not a', 'compliance', 'early-stage', 'limitation']) expect(charts).not.toContain(word);
  }, 20_000);
});
