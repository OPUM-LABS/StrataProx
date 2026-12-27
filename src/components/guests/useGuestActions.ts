import { useMemo } from 'react';
import { liveGuests } from '../../engine/guestCompare.ts';
import { copyGuest, newGuest, placeGuest } from '../../engine/guestList.ts';
import { allNodes } from '../../engine/networkRenderer.ts';
import { useNetworkPlan } from '../../engine/useNetworkPlan.ts';
import { useT } from '../../i18n/index.ts';
import { useRoute } from '../../lib/hashNav.ts';
import type { Guest, GuestKind } from '../../model/guests.ts';
import { projectStore, useProject } from '../../store/projectStore.ts';

/** The servers as last read, and what the list and the open guest have in common. */
export function useGuestActions() {
  const t = useT().guests.list;
  const config = useProject((s) => s.config);
  const servers = useProject((s) => s.servers);
  const plan = useNetworkPlan();
  const [, navigate] = useRoute();
  const live = useMemo(() => liveGuests(servers, allNodes(config).length), [servers, config]);
  const liveIds = live?.guests.map((g) => g.id) ?? [];

  const open = (guest?: number) => navigate({ view: 'guests', guest });
  const add = (guest: Guest) => {
    projectStore.getState().saveGuest(guest);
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
      if (!window.confirm(t.removeConfirm(guest.name))) return;
      open();
      projectStore.getState().removeGuest(guest.id);
    },
  };
}
