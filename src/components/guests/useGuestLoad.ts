import { useMemo } from 'react';
import { guestDataTb, guestLoad, readGuests, serversRun } from '../../engine/guestLoad.ts';
import { useProject } from '../../store/projectStore.ts';

/** What the guests of the project need, and whether its servers run. */
export function useGuestLoad() {
  const config = useProject((s) => s.config);
  const servers = useProject((s) => s.servers);
  const guests = useProject((s) => s.guests);
  const moves = useProject((s) => s.moves);
  return useMemo(() => {
    const live = readGuests(config, servers);
    return {
      load: guestLoad(guests, live, moves),
      dataTb: guestDataTb(guests, config, live, moves),
      run: serversRun(config, servers),
      readAt: live?.readAt,
    };
  }, [config, servers, guests, moves]);
}
