// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { useMemo } from 'react';
import { onOldDisks } from '../../engine/guestCover.ts';
import type { LiveGuest } from '../../model/serverFacts.ts';
import { useProject } from '../../store/projectStore.ts';

/** The guest as it was, when what there is of it is only on the old disks of a dead server. */
export function useOnOldDisks(id: number): LiveGuest | undefined {
  const change = useProject((s) => s.change);
  const guests = useProject((s) => s.guests);
  const servers = useProject((s) => s.servers);
  return useMemo(
    () => onOldDisks({ change, guests, servers }).find((g) => g.id === id),
    [change, guests, servers, id],
  );
}
