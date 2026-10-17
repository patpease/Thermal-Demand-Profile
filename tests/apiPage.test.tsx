// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { parseRequest } from '../src/api/request';
import { ApiPage } from '../src/ui/ApiPage';

beforeEach(() => {
  window.matchMedia = ((query: string) => ({ matches: false, media: query, addEventListener: () => {}, removeEventListener: () => {} })) as unknown as typeof window.matchMedia;
});
afterEach(() => cleanup());

describe('the API page (PLAN §9)', () => {
  it('shows the key panel, a runnable sample, curl, MCP setup and the tools', () => {
    const { container } = render(<ApiPage />);
    expect(screen.getByRole('button', { name: 'Get a free key' })).toBeTruthy();
    const sample = screen.getByRole('textbox', { name: 'Try a request' }) as HTMLTextAreaElement;
    expect(parseRequest(JSON.parse(sample.value)).errors).toEqual([]);
    expect(container.textContent).toContain('/api/v1/profiles');
    expect(container.textContent).toContain('"mcpServers"');
    for (const tool of ['generate_profiles', 'list_building_types', 'get_input_schema']) expect(container.textContent).toContain(tool);
    expect(container.querySelector('svg')).toBeTruthy(); // the (placeholder) mark
  });

  it('prints the fields in one unit system at a time', () => {
    const { container } = render(<ApiPage />);
    const table = () => container.querySelectorAll('table')[1]!.textContent ?? '';
    expect(table()).toContain('ft²');
    expect(table()).not.toContain('m²');
    fireEvent.click(screen.getByRole('button', { name: 'SI' }));
    expect(table()).toContain('m²');
    expect(table()).not.toContain('ft²');
    const sample = screen.getByRole('textbox', { name: 'Try a request' }) as HTMLTextAreaElement;
    expect(JSON.parse(sample.value).units).toBe('SI');
  });

  it('carries no scope text', () => {
    const { container } = render(<ApiPage />);
    const t = container.textContent!.toLowerCase();
    for (const word of ['not a', 'compliance', 'early-stage', 'limitation', 'balance point']) expect(t).not.toContain(word);
  });
});
