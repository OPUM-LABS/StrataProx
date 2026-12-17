import { describe, expect, it } from 'vitest';
import { APP_NAME, STORAGE_PREFIX } from './appInfo.ts';

describe('appInfo', () => {
  it('exposes stable identifiers used for persistence', () => {
    expect(APP_NAME).toBe('StrataProx');
    expect(STORAGE_PREFIX).toBe('strataprox');
  });
});
