// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { useT } from '../../i18n/index.ts';
import type { Retention } from '../../model/schema.ts';

const LEVELS = ['last', 'daily', 'weekly', 'monthly', 'yearly'] as const;

/** `14 days, 4 weeks, 6 months, 1 year`; null = the storage says it. */
export function useKeepWords(): (r: Retention | null) => string {
  const b = useT().backups.job;
  return (r) =>
    r === null
      ? b.keepsStorage
      : LEVELS.filter((l) => r[l] > 0)
          .map((l) => b.levels[l](r[l]))
          .join(', ') || b.keepsAll;
}
