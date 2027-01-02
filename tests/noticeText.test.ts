// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { expect, it } from 'vitest';
import { MESSAGES } from '../src/i18n/messages.ts';
import { noticeText } from '../src/lib/noticeText.ts';
import type { SyncNotice } from '../src/store/projectSync.ts';

/** One of them had a text without a name, was called like the others, and nobody saw the app any more (round 29). */
const KINDS: Record<Exclude<SyncNotice['kind'], 'theirs' | 'merged' | 'notSaved'>, true> = {
  ...{ conflict: true, deleted: true, gone: true, purged: true, missing: true, older: true },
  ...{ repaired: true, closed: true, cancelled: true, otherIn: true, arrived: true },
  ...{ wentAway: true, waits: true },
};
for (const locale of ['en', 'de'] as const)
  it(`every notice has a text (${locale})`, () => {
    for (const kind of Object.keys(KINDS) as SyncNotice['kind'][]) {
      const text = noticeText(MESSAGES[locale].projects.sync, { kind, name: 'Clinic', variant: 'x' }); // prettier-ignore
      expect(text.length, kind).toBeGreaterThan(20);
      expect(text, kind).not.toContain('undefined');
    }
  });
