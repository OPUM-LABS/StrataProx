import { useMemo } from 'react';
import { readGuests } from '../../engine/guestLoad.ts';
import type { LiveGuest } from '../../model/serverFacts.ts';
import { useProject } from '../../store/projectStore.ts';

/** The guests as they are on the servers, by name; none when no read tells. */
export function useLiveGuests(): LiveGuest[] {
  const config = useProject((s) => s.config);
  const servers = useProject((s) => s.servers);
  return useMemo(
    () =>
      [...(readGuests(config, servers)?.guests ?? [])].sort(
        (a, b) => a.name.localeCompare(b.name, 'en', { numeric: true }) || a.id - b.id,
      ),
    [config, servers],
  );
}
