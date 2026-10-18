// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { LEARN, SOURCES } from '../src/education/learn';
import { metrics } from '../src/engine/metrics';
import { designDays } from '../src/engine/rts/designDays';
import { run } from '../src/engine/run';
import { App } from '../src/ui/App';
import { LearnPanel } from '../src/ui/LearnPanel';
import { hourLabel, StatsPanel } from '../src/ui/StatsPanel';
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

describe('Learn (opened from the header, owner R1)', () => {
  it('is a header button beside units and theme, not a tab', () => {
    render(<App />);
    expect(screen.queryByRole('tab', { name: 'Learn' })).toBeNull();
    expect(screen.getByRole('tab', { name: 'Stats' })).toBeTruthy();
    const learn = screen.getByRole('button', { name: 'Learn' });
    expect(learn.closest('.header-actions')).toBeTruthy();
    fireEvent.click(learn);
    expect(learn.getAttribute('aria-pressed')).toBe('true');
    expect(screen.getAllByRole('tab').every((t) => t.getAttribute('aria-selected') === 'false')).toBe(true);
    // Back to a tab closes it.
    fireEvent.click(screen.getByRole('tab', { name: 'Overview' }));
    expect(learn.getAttribute('aria-pressed')).toBe('false');
  });

  it('the footer link opens it, and the scope is there and only there (rule 9)', () => {
    render(<App />);
    expect(screen.queryByText(/not a zone-by-zone/)).toBeNull();
    fireEvent.click(screen.getByRole('link', { name: /Learn: method/ }));
    expect(screen.getByRole('button', { name: 'Learn' }).getAttribute('aria-pressed')).toBe('true');
    const panel = screen.getByRole('region', { name: 'Learn' });
    expect(within(panel).getByText(/not a zone-by-zone/)).toBeTruthy();
    expect(within(panel).queryByText('This building’s numbers')).toBeNull();
  });

  it('prints the perimeter depth in the unit system on screen', () => {
    const { rerender } = render(<LearnPanel units="IP" />);
    expect(screen.getAllByText(/15 ft perimeter zone on each face/).length).toBe(1);
    rerender(<LearnPanel units="SI" />);
    expect(screen.getAllByText(/5 m perimeter zone on each face/).length).toBe(1);
  });

});

describe('the Stats tab (owner, R1)', () => {
  it('shows this building’s own numbers when there is a run, in either system', () => {
    const w = boston2024();
    const input = bostonOffice();
    const profile = run(input, w);
    const design = designDays(input, w);
    const b = { input, profile, design, metrics: metrics(profile, design, input.mix, input.geometry.gfa, '5A') };
    const { rerender } = render(<StatsPanel units="IP" b={b} />);
    expect(screen.getByText('This building’s numbers')).toBeTruthy();
    expect(screen.getByText(/Area \(ft²\)/)).toBeTruthy();
    expect(screen.queryByText(/Awaiting ASHRAE Ch. 18 RTF tables/)).toBeNull();
    rerender(<StatsPanel units="SI" b={b} />);
    expect(screen.getByText(/Area \(m²\)/)).toBeTruthy();
    expect(screen.queryByText(/ft²/)).toBeNull();
  });

  it('dates an hour of the year by its end', () => {
    expect(hourLabel(0)).toBe('Jan 1 01:00');
    expect(hourLabel(8759)).toBe('Dec 31 24:00');
  });
});
