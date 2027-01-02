import { useMemo } from 'react';
import { readGuests, serversRun } from '../../engine/guestLoad.ts';
import { movedUnread } from '../../engine/moves.ts';
import { useT } from '../../i18n/index.ts';
import { useProject } from '../../store/projectStore.ts';
import { ReadNow } from '../service/ReadNow.tsx';
import { Banner } from '../ui/Banner.tsx';

/** VMs that moved here since the last read: what stands below comes from it, and lacks them. */
export function MovedUnread() {
  const t = useT().moves;
  const config = useProject((s) => s.config);
  const servers = useProject((s) => s.servers);
  const moves = useProject((s) => s.moves);
  const names = useMemo(() => {
    if (!moves?.length || !serversRun(config, servers)) return [];
    return movedUnread(moves, new Set(readGuests(config, servers)?.guests.map((g) => g.id)));
  }, [moves, config, servers]);
  if (names.length === 0) return null;
  return (
    <Banner tone="warning" title={t.unread(names.join(', '))}>
      <ReadNow />
    </Banner>
  );
}
