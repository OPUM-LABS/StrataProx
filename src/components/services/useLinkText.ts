// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { useMemo } from 'react';
import type { Link } from '../../engine/insides.ts';
import { useT } from '../../i18n/index.ts';
import { useProject } from '../../store/projectStore.ts';
import { useLiveGuests } from '../operation/useLiveGuests.ts';

/** What a guest is called: as on the servers, else as planned, else its number. */
export function useGuestName(): (id: number) => string {
  const live = useLiveGuests();
  const planned = useProject((s) => s.guests);
  return useMemo(() => {
    const names = new Map(planned.map((g) => [g.id, g.name]));
    for (const g of live) if (g.name) names.set(g.id, g.name);
    return (id) => names.get(id) ?? String(id);
  }, [live, planned]);
}

/** “app01 uses sql01 (SQL Server)”. */
export function useLinkText(): (link: Link) => string {
  const t = useT().services.inside;
  const name = useGuestName();
  return (l) => t.uses(name(l.from), name(l.to), l.what || t.port(l.port));
}
