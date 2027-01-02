// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { useMemo } from 'react';
import { diskDifferences } from '../../engine/realStorage.ts';
import { storageTable } from '../../engine/storageTable.ts';
import { isInUse } from '../../lib/inUse.ts';
import { readBeforeChange } from '../../lib/readBefore.ts';
import { useProject } from '../../store/projectStore.ts';

/**
 * The storages as the last read found them, for a cluster in use. With an open change the design
 * is what is to come, so nothing of it is said there.
 */
export function useReal() {
  const config = useProject((s) => s.config);
  const servers = useProject((s) => s.servers);
  // Read before the last change was finished, they are the disks of before it: taken over, they would
  // undo it in the design.
  const inUse = useProject((s) => isInUse(s) && !s.change && readBeforeChange(s) === null);
  return useMemo(
    () => ({
      inUse,
      table: inUse ? storageTable(config, servers) : null,
      differ: inUse ? diskDifferences(config, servers) : [],
    }),
    [config, servers, inUse],
  );
}
