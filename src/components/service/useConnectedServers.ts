import { useMemo } from 'react';
import { ownServers } from '../../lib/connectedServers.ts';
import type { ServiceServer } from '../../lib/serviceTypes.ts';
import { useProject } from '../../store/projectStore.ts';

/** The connected servers of the open project, and those of other projects. */
export function useConnectedServers(connected: readonly ServiceServer[] | undefined) {
  const config = useProject((s) => s.config);
  const servers = useProject((s) => s.servers);
  const follows = useProject((s) => s.follows);
  return useMemo(
    () => ownServers(connected ?? [], { config, servers, follows }),
    [connected, config, servers, follows],
  );
}
