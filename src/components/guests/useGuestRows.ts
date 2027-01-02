// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { guestNetworks } from '../../engine/guestGuide.ts';
import { useNetworkPlan } from '../../engine/useNetworkPlan.ts';
import { useMemo } from 'react';
import { guestOs } from '../../engine/guestOs.ts';
import { type GuestRow, guestStatus } from '../../engine/guestStatus.ts';
import { useLocale } from '../../i18n/index.ts';
import { useProject } from '../../store/projectStore.ts';
import { useGuestActions } from './useGuestActions.ts';

/** Every guest of the project with its state and system, for the lists and their search. */
export function useGuestRows(): GuestRow[] {
  const guests = useProject((s) => s.guests);
  const servers = useProject((s) => s.servers);
  const locale = useLocale();
  const { live } = useGuestActions();
  const config = useProject((s) => s.config);
  const plan = useNetworkPlan();
  const networks = useMemo(() => guestNetworks(config, plan, locale), [config, plan, locale]);
  return useMemo(
    () =>
      guests.map((guest) => {
        const status = guestStatus(guest, live, locale, networks);
        const { name } = guestOs(guest, status.check?.live ?? null, servers);
        return { guest, ...status, system: name };
      }),
    [guests, live, locale, servers, networks],
  );
}
