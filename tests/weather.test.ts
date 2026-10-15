import { describe, expect, it } from 'vitest';

import { HOURS_PER_YEAR } from '@peasestudio/weather';

describe('@peasestudio/weather', () => {
  it('resolves as a workspace package', () => {
    expect(HOURS_PER_YEAR).toBe(8760);
  });
});
