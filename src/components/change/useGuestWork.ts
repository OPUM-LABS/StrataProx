// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { useMemo } from 'react';
import { changedSince } from '../../engine/changeGuests.ts';
import type { GuestRow } from '../../engine/guestStatus.ts';
import { useProject } from '../../store/projectStore.ts';
import { useGuestRows } from '../guests/useGuestRows.ts';

/** The guests the open change creates or changes; what was different before it is not its work. */
export function useGuestWork(): GuestRow[] {
  const rows = useGuestRows();
  const guests = useProject((s) => s.guests);
  const change = useProject((s) => s.change);
  return useMemo(() => {
    // Begun before the guests were kept with it: then nobody knows, and all of them are named.
    const mine = change?.guests ? changedSince(guests, change.guests) : null;
    return rows.filter(
      (r) =>
        (r.status === 'planned' || r.status === 'different') && (!mine || mine.has(r.guest.id)),
    );
  }, [rows, guests, change]);
}
