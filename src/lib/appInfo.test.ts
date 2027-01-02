// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { describe, expect, it } from 'vitest';
import { APP_NAME, STORAGE_PREFIX } from './appInfo.ts';

describe('appInfo', () => {
  it('exposes stable identifiers used for persistence', () => {
    expect(APP_NAME).toBe('StrataProx');
    expect(STORAGE_PREFIX).toBe('strataprox');
  });
});
