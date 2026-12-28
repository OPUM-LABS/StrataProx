import { useMemo } from 'react';
import { diskDifferences } from '../../engine/realStorage.ts';
import { storageTable } from '../../engine/storageTable.ts';
import { isInUse } from '../../lib/inUse.ts';
import { useProject } from '../../store/projectStore.ts';

/**
 * The storages as the last read found them, for a cluster in use. With an open change the design
 * is what is to come, so nothing of it is said there.
 */
export function useReal() {
  const config = useProject((s) => s.config);
  const servers = useProject((s) => s.servers);
  const inUse = useProject((s) => isInUse(s) && !s.change);
  return useMemo(
    () => ({
      inUse,
      table: inUse ? storageTable(config, servers) : null,
      differ: inUse ? diskDifferences(config, servers) : [],
    }),
    [config, servers, inUse],
  );
}
