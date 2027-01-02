// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { retentionOf } from '../model/backupTargets.ts';
import { planStorages, storageDetails } from '../model/extraStorage.ts';
import type { BackupJob, ProjectConfig } from '../model/schema.ts';
import { backupDataTb, DATASTORE_FILL, retentionSpan, USUAL_COMPRESSED } from './backupSize.ts';

/**
 * The space of backups that Proxmox VE writes straight to a storage. Without a backup server
 * every one of them is a full copy of the guest, only compressed. Pure.
 */

export interface StorageBackups {
  /** Copies of the guests that stay, over all jobs. */
  points: number;
  /** Size of the storage that usually does. */
  usualTb: number;
  /** And that is enough in any case: nothing gets smaller. */
  mostTb: number;
}

/**
 * Null = it cannot be told: a job keeps everything or leaves that to the storage, or nobody knows
 * how much its guests hold (`dataOf` counts them, where the project has them).
 */
export function storageBackups(
  config: ProjectConfig,
  id: string,
  dataOf?: (job: BackupJob) => number | null,
): StorageBackups | null {
  const jobs = (config.backup.jobs ?? []).filter((j) => j.storage === id);
  if (jobs.length === 0) return null;
  let copies = 0;
  let points = 0;
  for (const j of jobs) {
    const keep = retentionOf(config, j);
    const n = keep ? retentionSpan(keep).points : 0;
    const all = j.all && j.guests.length === 0 && !j.node;
    const own = config.backup.dataTb;
    const data = all && own > 0 ? own : (dataOf?.(j) ?? (all ? backupDataTb(config) : null));
    if (n === 0 || data === null) return null;
    points += n;
    copies += n * data;
  }
  return {
    points,
    usualTb: (copies * USUAL_COMPRESSED) / DATASTORE_FILL,
    mostTb: copies / DATASTORE_FILL,
  };
}

/** What a storage has for backups: its size without the data planned on it; 0 = not given. */
export function roomForBackups(config: ProjectConfig, id: string): number {
  const p = planStorages(config).find((x) => x.id === id);
  if (!p) return 0;
  const { sizeTb, dataTb } = storageDetails(config, p);
  return sizeTb > 0 ? Math.max(0.01, sizeTb - dataTb) : 0;
}
