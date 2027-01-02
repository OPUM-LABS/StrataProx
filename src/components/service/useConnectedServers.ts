// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { useMemo } from 'react';
import { ownServers } from '../../lib/connectedServers.ts';
import type { ServiceServer } from '../../lib/serviceTypes.ts';
import { useSameCustomer } from '../../store/useSameCustomer.ts';
import { useProject } from '../../store/projectStore.ts';

/**
 * The connected servers of the open project, and those of other projects of the same
 * customer; no other machines.
 */
export function useConnectedServers(connected: readonly ServiceServer[] | undefined) {
  const config = useProject((s) => s.config);
  const servers = useProject((s) => s.servers);
  const follows = useProject((s) => s.follows);
  const followsBackup = useProject((s) => s.followsBackup);
  const ours = useSameCustomer();
  return useMemo(
    () =>
      ownServers(
        (connected ?? []).filter(
          (s) => !s.machine && (ours(s) || s.id === follows || s.id === followsBackup),
        ),
        { config, servers, follows, followsBackup },
      ),
    [connected, ours, config, servers, follows, followsBackup],
  );
}
