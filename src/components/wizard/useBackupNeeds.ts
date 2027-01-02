// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { useMemo } from 'react';
import { backupGuests, datastoreNow } from '../../engine/backupGuests.ts';
import { backupDataTb, backupSize } from '../../engine/backupSize.ts';
import { roomForBackups, storageBackups } from '../../engine/storageBackups.ts';
import { useT } from '../../i18n/index.ts';
import { useProject } from '../../store/projectStore.ts';

/** What the backups need, and what their targets have: counted once for the whole page. */
export function useBackupNeeds() {
  const config = useProject((s) => s.config);
  const guests = useProject((s) => s.guests);
  const servers = useProject((s) => s.servers);
  const moves = useProject((s) => s.moves);
  const facts = useProject((s) => s.backupServer);
  const t = useT();
  return useMemo(() => {
    const project = { config, guests, servers, moves };
    const counted = backupGuests(project);
    return {
      counted,
      /** Data that goes to the backup server; null = nobody knows. */
      dataTb: backupDataTb(config),
      size: backupSize(config),
      now: datastoreNow(project, facts),
      storage: (id: string) => ({
        need: storageBackups(config, id, (job) => backupGuests(project, job)?.dataTb || null),
        hasTb: roomForBackups(config, id),
      }),
      tb: (n: number) => {
        const digits = n < 1 ? 100 : n < 10 ? 10 : 1;
        return t.common.num(String(Math.round(n * digits) / digits));
      },
    };
  }, [config, guests, servers, moves, facts, t]);
}
