// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import type { ProjectConfig } from '../model/schema.ts';
import { currentReads, type LiveGuest, type ServerFacts } from '../model/serverFacts.ts';
import { coverWay } from './coverGuests.ts';
import { readGuests } from './guestLoad.ts';
import { newestBackup, storedBackups } from './storedBackups.ts';

export interface NowWay {
  guest: LiveGuest;
  storage: string;
  /** On a backup server, which can check it. */
  pbs: boolean;
}

/**
 * Where a backup of one guest goes when it is made right now: to where its last one is, else to
 * where the others are, else to where the jobs save. Null = nobody knows. Pure.
 */
export function backupNowWay(
  config: ProjectConfig,
  servers: Record<string, ServerFacts>,
  id: number | null | undefined,
): NowWay | null {
  const guest = readGuests(config, servers)?.guests.find((g) => g.id === id);
  if (!guest) return null;
  const stored = storedBackups(Object.values(currentReads(servers)));
  const own = stored ? newestBackup(stored, guest.id) : null;
  const at = own ?? stored?.[0];
  const storage = at?.storage ?? coverWay({ config, servers })?.job.storage;
  if (!storage || !/^[\w.-]+$/.test(storage)) return null;
  const type = stored?.find((s) => s.storage === storage)?.type;
  return { guest, storage, pbs: type === 'pbs' };
}

export const backupNowCommand = ({ guest, storage }: NowWay): string =>
  `vzdump ${guest.id} --storage ${storage} --mode snapshot`;
