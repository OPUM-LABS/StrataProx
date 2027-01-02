// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import type { Messages } from '../i18n/messages.ts';
import { projectLibrary } from '../store/projectLibrary.ts';
import type { ServiceServer } from './serviceTypes.ts';

/** Who uses a connection, as the service says: it knows every project, also those not shown here. */
type Used = Pick<ServiceServer, 'usedBy' | 'usedElsewhere'>;

export const isUnused = (s: Used): boolean => !s.usedBy?.length && !s.usedElsewhere;

/** The other projects that would lose it, too. */
export const otherUsers = (s: Used, open = projectLibrary().getIndex().activeId) =>
  (s.usedBy ?? []).filter((p) => p.id !== open);

export function usersText(s: Used, t: Messages['service']['reading']): string {
  if (isUnused(s)) return t.unused;
  const names = (s.usedBy ?? []).map((p) => p.name);
  return t.usedBy([...names, ...(s.usedElsewhere ? [t.usedMore] : [])].join(', '));
}
