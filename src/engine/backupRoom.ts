// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import type { Guest } from '../model/guests.ts';
import { currentReads, type ServerFacts } from '../model/serverFacts.ts';
import { guestDiskGb } from './guestList.ts';

/** Whether the next backups fit where they go: one that does not ends those of everybody. Pure. */

/** Bytes free in this storage, as read; null = no read tells. */
export function freeIn(
  servers: Record<string, ServerFacts>,
  storage: string | undefined,
): number | null {
  const s = Object.values(currentReads(servers)).flatMap((f) => f.live.storageStatus ?? []).find((x) => x.id === storage && x.totalBytes); // prettier-ignore
  return s ? s.totalBytes! - (s.usedBytes ?? 0) : null;
}

/** The disks of a guest as if they were full; Proxmox VE counts a GB as 2^30 bytes. */
export const diskBytes = (project: readonly Guest[], id: number): number => {
  const g = project.find((x) => x.id === id);
  return g ? guestDiskGb(g) * 2 ** 30 : 0;
};

/** Who does not fit beside the others, the largest first. */
export function tooLarge(
  ids: readonly number[],
  project: readonly Guest[],
  free: number | null,
): Set<number> {
  const out = new Set<number>();
  if (free === null) return out;
  const bytes = (id: number) => diskBytes(project, id);
  let sum = ids.reduce((n, id) => n + bytes(id), 0);
  for (const id of ids.toSorted((a, b) => bytes(b) - bytes(a))) {
    if (sum <= free) break;
    out.add(id);
    sum -= bytes(id);
  }
  return out;
}
