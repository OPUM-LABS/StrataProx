// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { hiddenIds } from '../../engine/testCopy.ts';
import { useMemo } from 'react';
import { liveGuests, wasThere } from '../../engine/guestCompare.ts';
import { copyGuest, newGuest, placeGuest } from '../../engine/guestList.ts';
import { allNodes } from '../../engine/networkRenderer.ts';
import { useNetworkPlan } from '../../engine/useNetworkPlan.ts';
import { useT } from '../../i18n/index.ts';
import { useRoute } from '../../lib/hashNav.ts';
import type { Guest, GuestKind } from '../../model/guests.ts';
import { removeWithWayBack } from '../../store/removedGuest.ts';
import { projectStore, useProject } from '../../store/projectStore.ts';

/** The servers as last read, and what the list and the open guest have in common. */
export function useGuestActions() {
  const t = useT().guests.list;
  const config = useProject((s) => s.config);
  const servers = useProject((s) => s.servers);
  const plan = useNetworkPlan();
  const [, navigate] = useRoute();
  const live = useMemo(() => liveGuests(servers, allNodes(config).length), [servers, config]);
  const moves = useProject((s) => s.moves);
  // Those that are still to move here have their numbers already.
  const liveIds = [
    ...(live?.guests.map((g) => g.id) ?? []),
    ...(moves ?? []).flatMap((m) => m.vmid ?? []),
    // A template has one as well, and no list of guests shows it.
    ...hiddenIds(servers),
  ];

  const open = (guest?: number) => navigate({ view: 'guests', guest });
  const add = (guest: Guest) => {
    projectStore.getState().saveGuest({ ...guest, made: Math.random().toString(36).slice(2, 12) });
    open(guest.id);
  };
  return {
    live,
    open,
    create: (kind: GuestKind) =>
      add(
        placeGuest(
          newGuest(kind, projectStore.getState().guests, liveIds, config.cluster.vmIds),
          config,
          plan,
        ),
      ),
    copy: (guest: Guest) =>
      add(copyGuest(guest, projectStore.getState().guests, liveIds, config.cluster.vmIds)),
    remove: (guest: Guest) => {
      const there = live?.guests.some((g) => g.id === guest.id) || wasThere(guest);
      if (!window.confirm((there ? t.removeConfirm : t.removePlanned)(guest.name))) return;
      open();
      removeWithWayBack(guest);
    },
  };
}
