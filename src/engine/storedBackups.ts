// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import type { StoredBackups } from '../model/backupFacts.ts';
import type { ServerFacts } from '../model/serverFacts.ts';

/** The backups that are there, by storage and by guest, as the servers list them. Pure. */

/** Every storage once: all servers of a cluster see the shared ones. */
/** Storages that are the same on every server. */
const SHARED: ReadonlySet<string> = new Set(['pbs', 'nfs', 'cifs', 'cephfs', 'glusterfs']);

export function storedBackups(reads: readonly ServerFacts[]): StoredBackups[] | null {
  // The newest read first: of a storage all servers share, an old one tells of backups that are gone,
  // or hides that last night's is missing (round 29, a server that had died since).
  const told = reads.filter((f) => f.stored).toSorted((a, b) => b.collectedAt.localeCompare(a.collectedAt)); // prettier-ignore
  if (told.length === 0) return null;
  const by = new Map<string, StoredBackups>();
  for (const f of told)
    for (const s of f.stored!) {
      const before = by.get(s.storage);
      if (!before) by.set(s.storage, { ...s, guests: [...s.guests] });
      else if (!SHARED.has(s.type))
        // A local storage of the same name holds other backups on each server.
        for (const g of s.guests) {
          const i = before.guests.findIndex((x) => x.id === g.id);
          if (i < 0) before.guests.push(g);
          else if (g.newest > before.guests[i]!.newest) before.guests[i] = g;
        }
    }
  return [...by.values()];
}

export interface GuestBackup {
  storage: string;
  type: string;
  count: number;
  /** Missing = not told. */
  bytes?: number | undefined;
  newest: number;
  verified: boolean | null;
  lastGood: number | null;
  damaged: number;
}

/** The newest backup of a guest wherever it is; null = there is none. */
export function newestBackup(stored: readonly StoredBackups[], id: number): GuestBackup | null {
  return (
    stored
      .flatMap((s) =>
        s.guests
          .filter((g) => g.id === id)
          .map((g) => ({ storage: s.storage, type: s.type, ...g })),
      )
      .sort((a, b) => b.newest - a.newest)[0] ?? null
  );
}
