// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import type { Messages } from '../i18n/messages.ts';
import type { SyncNotice } from '../store/projectSync.ts';

/** What a notice about the projects says; some of them are about nothing that has a name. */
export function noticeText(
  t: Messages['projects']['sync'],
  n: Pick<SyncNotice, 'kind' | 'name' | 'variant' | 'by'>,
): string {
  // prettier-ignore
  const say: unknown = (t as Record<string, unknown>)[n.kind];
  if (typeof say === 'string') return say;
  return typeof say === 'function' ? String(say(n.name, n.variant, n.by || t.somebody)) : n.name;
}
