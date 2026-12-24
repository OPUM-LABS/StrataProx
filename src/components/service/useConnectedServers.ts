import { useMemo } from 'react';
import { ownServers } from '../../lib/connectedServers.ts';
import type { ServiceServer } from '../../lib/serviceTypes.ts';
import { useProject } from '../../store/projectStore.ts';

/** The connected servers of the open project, and those of other projects; no other machines. */
export function useConnectedServers(connected: readonly ServiceServer[] | undefined) {
  const config = useProject((s) => s.config);
  const servers = useProject((s) => s.servers);
  const follows = useProject((s) => s.follows);
  const followsBackup = useProject((s) => s.followsBackup);
  return useMemo(
    () =>
      ownServers(
        (connected ?? []).filter((s) => !s.machine),
        { config, servers, follows, followsBackup },
      ),
    [connected, config, servers, follows, followsBackup],
  );
}
