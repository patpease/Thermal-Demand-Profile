// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { BRAND } from '../src/config/branding';
import { App } from '../src/ui/App';

beforeEach(() => {
  window.matchMedia = ((query: string) => ({
    matches: false,
    media: query,
    addEventListener: () => {},
    removeEventListener: () => {},
  })) as unknown as typeof window.matchMedia;
});

afterEach(() => {
  cleanup();
  document.documentElement.removeAttribute('data-theme');
  window.localStorage.clear();
});

describe('the shell', () => {
  it('names the tool', () => {
    render(<App />);
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe(BRAND.appName);
  });

  it('opens in IP, with one unit system pressed at a time', () => {
    render(<App />);
    const ip = screen.getByRole('button', { name: 'IP' });
    const si = screen.getByRole('button', { name: 'SI' });
    expect(ip.getAttribute('aria-pressed')).toBe('true');
    expect(si.getAttribute('aria-pressed')).toBe('false');
    fireEvent.click(si);
    expect(ip.getAttribute('aria-pressed')).toBe('false');
    expect(si.getAttribute('aria-pressed')).toBe('true');
  });

  it('keeps scope and limitations out of the header and footer (they live on Learn)', () => {
    const { container } = render(<App />);
    const chrome = [...container.querySelectorAll('header, footer')].map((e) => e.textContent ?? '').join(' ');
    for (const word of ['not a', 'not for', 'scope statement', 'compliance', 'early-stage', 'limitation:']) {
      expect(chrome.toLowerCase()).not.toContain(word);
    }
  });

  it('says nothing about a balance point', () => {
    const { container } = render(<App />);
    expect(container.textContent?.toLowerCase()).not.toContain('balance point');
  });

  it('pins the opposite theme from the one showing', () => {
    render(<App />);
    fireEvent.click(screen.getByRole('button', { name: 'Toggle theme' }));
    expect(document.documentElement.getAttribute('data-theme')).toBe('dark');
  });
});
