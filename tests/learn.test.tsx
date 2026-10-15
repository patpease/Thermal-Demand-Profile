// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { LEARN, SOURCES } from '../src/education/learn';
import { metrics } from '../src/engine/metrics';
import { designDays } from '../src/engine/rts/designDays';
import { run } from '../src/engine/run';
import { App } from '../src/ui/App';
import { hourLabel, LearnPanel } from '../src/ui/LearnPanel';
import { boston2024, bostonOffice } from './helpers/fixtures';

beforeEach(() => {
  window.matchMedia = ((query: string) => ({ matches: false, media: query, addEventListener: () => {}, removeEventListener: () => {} })) as unknown as typeof window.matchMedia;
});
afterEach(() => cleanup());

describe('the Learn content', () => {
  it('every source a section cites exists, and every method section cites one', () => {
    for (const s of LEARN) {
      for (const id of s.sources) expect(SOURCES[id], `${s.id} → ${id}`).toBeTruthy();
      if (!['simultaneous', 'scope'].includes(s.id)) expect(s.sources.length, s.id).toBeGreaterThan(0);
    }
  });

  it('prose with a quantity reads its unit from the system (rule 2): no literal °F, °C or ft', () => {
    for (const s of LEARN) for (const p of s.paragraphs) if (typeof p === 'string') expect(p, s.id).not.toMatch(/\d\s*(°F|°C|ft\b|m\b)/);
  });

  it('says nothing about a balance point', () => {
    for (const s of LEARN) for (const p of s.paragraphs) expect(typeof p === 'string' ? p : p('IP')).not.toMatch(/balance.point/i);
  });
});

describe('the Learn tab', () => {
  it('the footer link opens it, and the scope is there and only there (rule 9)', () => {
    render(<App />);
    expect(screen.queryByText(/not a zone-by-zone/)).toBeNull();
    fireEvent.click(screen.getByRole('link', { name: /Learn: method/ }));
    expect(screen.getByRole('tab', { name: 'Learn' }).getAttribute('aria-selected')).toBe('true');
    const panel = screen.getByRole('tabpanel');
    expect(within(panel).getByText(/not a zone-by-zone/)).toBeTruthy();
  });

  it('prints the perimeter depth in the unit system on screen', () => {
    const { rerender } = render(<LearnPanel units="IP" />);
    expect(screen.getAllByText(/15 ft perimeter ring/).length).toBe(1);
    rerender(<LearnPanel units="SI" />);
    expect(screen.getAllByText(/5 m perimeter ring/).length).toBe(1);
  });

  it('shows this building’s own numbers when there is a run, in either system', () => {
    const w = boston2024();
    const input = bostonOffice();
    const profile = run(input, w);
    const design = designDays(input, w);
    const b = { input, profile, design, metrics: metrics(profile, design, input.mix, input.geometry.gfa, '5A') };
    const { rerender } = render(<LearnPanel units="IP" building={b} />);
    expect(screen.getByText('This building’s numbers')).toBeTruthy();
    expect(screen.getByText(/Area \(ft²\)/)).toBeTruthy();
    expect(screen.getByText(/Awaiting ASHRAE Ch. 18 RTF tables/)).toBeTruthy();
    rerender(<LearnPanel units="SI" building={b} />);
    expect(screen.getByText(/Area \(m²\)/)).toBeTruthy();
    expect(screen.queryByText(/ft²/)).toBeNull();
  });

  it('dates an hour of the year by its end', () => {
    expect(hourLabel(0)).toBe('Jan 1 01:00');
    expect(hourLabel(8759)).toBe('Dec 31 24:00');
  });
});
