// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import type { Finding } from '../src/engine/rulesEngine.ts';

/** What a finding is about, in one line: `web (100: scsi0), dns (200)`. */
export const named = (f: Finding | undefined): string =>
  (f?.items ?? [])
    .map(({ name, guest, note }) => {
      const more = [guest, note].filter(Boolean).join(': ');
      return more ? `${name} (${more})` : name;
    })
    .join(', ');
