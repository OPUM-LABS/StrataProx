import { plannedDataTb } from './storageCapacity.ts';
import { hasCeph } from '../model/extraStorage.ts';
import type { ProjectConfig, Retention } from '../model/schema.ts';

/**
 * Datastore size for a Proxmox Backup Server (PLAN.md v1.7 item 5).
 *
 * PBS stores each chunk once, so the first backup costs the data itself and every further
 * backup kept costs only what changed since the one before it. Assumptions, shown to the
 * user with the result:
 * - one backup a day;
 * - the daily change rate `r` hits blocks at random, so over `g` days `1 − (1 − r)^g` of the
 *   data has changed. Real workloads rewrite the same blocks again, so this is an upper
 *   estimate;
 * - no compression and no deduplication between guests (both only make it smaller);
 * - the datastore is filled to at most 80 %, leaving room for garbage collection and growth.
 */

/** Fill level the datastore is sized for. */
export const DATASTORE_FILL = 0.8;

/** Prune levels in the order PBS applies them, with the days between two kept backups. */
const LEVELS: { key: keyof Retention; gapDays: number }[] = [
  { key: 'daily', gapDays: 1 },
  { key: 'weekly', gapDays: 7 },
  { key: 'monthly', gapDays: 30 },
  { key: 'yearly', gapDays: 365 },
];

export interface RetentionSpan {
  /** Backups kept in all. */
  points: number;
  /** How far back the oldest kept backup reaches, in days (0 = nothing is pruned). */
  days: number;
}

/** Backups kept and how far back they reach, with one backup a day. */
export function retentionSpan(r: Retention): RetentionSpan {
  return walk(r, 0).span;
}

export interface BackupSize {
  dataTb: number;
  changeRatePct: number;
  /** Data stored on the datastore, in TB (upper estimate). */
  storedTb: number;
  /** Datastore size to plan, so it stays below `DATASTORE_FILL`. */
  diskTb: number;
  span: RetentionSpan;
}

/** The data the backups hold: the backup setting, else the planned data of the storage. */
export function backupDataTb(config: ProjectConfig): number | null {
  const own = config.backup.dataTb;
  if (own > 0) return own;
  const main = plannedDataTb(config);
  if (main !== null) return main;
  const ceph = hasCeph(config) ? config.storage.ceph.plannedDataTb : 0;
  return ceph > 0 ? ceph : null;
}

/** Null when the data size is unknown or nothing is ever pruned. */
export function backupSize(config: ProjectConfig): BackupSize | null {
  const dataTb = backupDataTb(config);
  const { retention, changeRatePct } = config.backup;
  if (dataTb === null) return null;
  const { span, changed } = walk(retention, changeRatePct / 100);
  if (span.points === 0) return null;
  const storedTb = dataTb * (1 + changed);
  return { dataTb, changeRatePct, storedTb, diskTb: storedTb / DATASTORE_FILL, span };
}

/** Walks the prune levels: points kept, days covered, and changed data in units of the data. */
function walk(r: Retention, rate: number): { span: RetentionSpan; changed: number } {
  let points = 0;
  let days = 0;
  let changed = 0;
  // keep-last counts as dailies when there is one backup a day.
  const counts = { ...r, daily: Math.max(r.daily, r.last) };
  for (const { key, gapDays } of LEVELS) {
    const n = counts[key];
    if (n === 0) continue;
    // Backups of this level that a finer level already keeps.
    const already = days > 0 ? Math.ceil(days / gapDays) : 0;
    const extra = Math.max(0, n - already);
    // The very first backup kept is the full copy; every further one adds its changes.
    const deltas = points === 0 ? extra - 1 : extra;
    changed += Math.max(0, deltas) * (1 - (1 - rate) ** gapDays);
    points += extra;
    days = Math.max(days, n * gapDays);
  }
  return { span: { points, days }, changed };
}

/** The prune options for `prune-job create`, e.g. `--keep-daily 14 --keep-weekly 4`. */
export function keepOptions(r: Retention): string {
  return (['last', 'daily', 'weekly', 'monthly', 'yearly'] as const)
    .filter((k) => r[k] > 0)
    .map((k) => `--keep-${k} ${r[k]}`)
    .join(' ');
}
