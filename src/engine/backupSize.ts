// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import type { ServerFacts } from '../model/serverFacts.ts';
import { guestsDataTb } from './storageCapacity.ts';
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

/**
 * Rules of thumb for the usual case, no measurement: about half of the changes hit blocks that had
 * changed before, and compression leaves about 70 % of ordinary data.
 */
export const USUAL_CHANGES = 0.5;
export const USUAL_COMPRESSED = 0.7;

/** Prune levels in the order PBS applies them, with the days between two kept backups. */
const LEVELS: { key: keyof Retention; gapDays: number }[] = [
  { key: 'last', gapDays: 1 },
  { key: 'daily', gapDays: 1 },
  { key: 'weekly', gapDays: 7 },
  { key: 'monthly', gapDays: 30 },
  { key: 'yearly', gapDays: 365 },
];

export interface RetentionSpan {
  /** Backups kept in all. */
  points: number;
  /** Age of the oldest one in days, at the time of the year when it is least (0 = never pruned). */
  days: number;
  /** And when it is most: right before the next one of the coarsest level goes. */
  most: number;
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
  /** Datastore size that is enough in any case, so it stays below `DATASTORE_FILL`. */
  diskTb: number;
  /** Datastore size that usually does. */
  usualTb: number;
  span: RetentionSpan;
}

/**
 * The data the backups hold: the backup setting, else what the guests in them have (counted with the
 * design, guestLoad.ts), else the planned data of the storages. One number for the page of the
 * backups, the order list, the checks and the project after a loss.
 */
export function backupDataTb(config: ProjectConfig): number | null {
  const own = config.backup.dataTb;
  if (own > 0) return own;
  const planned = guestsDataTb(config);
  const guestsTb = config.cluster.compute.counted?.backupTb ?? 0;
  // A first VM on the list is not all there will be: until the cluster runs, the larger number counts.
  if (guestsTb > 0) return config.meta.running ? guestsTb : Math.max(guestsTb, planned ?? 0);
  return planned;
}

/** Null when the data size is unknown or nothing is ever pruned. */
export function backupSize(config: ProjectConfig): BackupSize | null {
  const dataTb = backupDataTb(config);
  const { retention, changeRatePct } = config.backup;
  if (dataTb === null) return null;
  const { span, changed } = walk(retention, changeRatePct / 100);
  if (span.points === 0) return null;
  const storedTb = dataTb * (1 + changed);
  const usual = dataTb * (1 + changed * USUAL_CHANGES) * USUAL_COMPRESSED;
  return {
    ...{ dataTb, changeRatePct, storedTb, span },
    diskTb: storedTb / DATASTORE_FILL,
    usualTb: usual / DATASTORE_FILL,
  };
}

/**
 * The backup server holds about as many backups of most guests as the rules keep, and its
 * storage still has room: then what was read counts more than an estimate (round 28).
 */
export function keepsAll(
  servers: readonly Pick<ServerFacts, 'stored' | 'live'>[],
  points: number,
): boolean {
  return servers.some((f) =>
    (f.stored ?? []).some((s) => {
      if (s.type !== 'pbs' || s.guests.length === 0) return false;
      const at = f.live.storageStatus?.find((x) => x.id === s.storage);
      const most = s.guests.filter((g) => g.count >= points * 0.8).length;
      return (
        !!at?.totalBytes &&
        // Some of them were added to the job since: their first copy, the largest, is there as well.
        most >= s.guests.length * 0.6 &&
        (at.usedBytes ?? 0) < at.totalBytes * DATASTORE_FILL
      );
    }),
  );
}

const DAY = 86_400_000;
/** The last day before the week, month or year of a day (in days since 1970, UTC). */
const before: Record<'weekly' | 'monthly' | 'yearly', (day: number) => number> = {
  // 1970 began on a Thursday; weeks begin on Monday.
  weekly: (day) => day - ((day + 3) % 7) - 1,
  monthly: (day) => {
    const d = new Date(day * DAY);
    return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1) / DAY - 1;
  },
  yearly: (day) => Date.UTC(new Date(day * DAY).getUTCFullYear(), 0, 1) / DAY - 1,
};

let lastAges: { key: string; ages: [number, number] } | null = null;
/**
 * The least and the greatest age of the oldest backup over a year. Every level goes on where the
 * one before it ends, with the last backup of the week, month or year before: that can be the
 * day before or nearly a whole period earlier.
 */
function ages(r: Retention): [number, number] {
  const key = LEVELS.map((l) => r[l.key]).join();
  if (lastAges?.key === key) return lastAges.ages;
  let least = Infinity;
  let most = 0;
  const start = Date.UTC(2027, 0, 1) / DAY;
  for (let now = start; now < start + 365; now++) {
    let oldest = now - Math.max(0, r.last + r.daily - 1);
    // Without a finer level the newest backup is the first one of this level.
    let first = r.last + r.daily === 0;
    for (const level of ['weekly', 'monthly', 'yearly'] as const)
      for (let i = 0; i < r[level]; i++) {
        if (first) first = false;
        else oldest = before[level](oldest);
      }
    least = Math.min(least, now - oldest);
    most = Math.max(most, now - oldest);
  }
  lastAges = { key, ages: [least, most] };
  return lastAges.ages;
}

/**
 * Walks the prune levels: points kept, days covered, and changed data in units of the data. The
 * levels add up: Proxmox Backup Server skips a period that has a kept backup already without
 * counting it, so 14 daily and 4 weekly ones are 18 backups
 * (https://pbs.proxmox.com/docs/maintenance.html#pruning).
 */
function walk(r: Retention, rate: number): { span: RetentionSpan; changed: number } {
  let points = 0;
  let changed = 0;
  for (const { key, gapDays } of LEVELS) {
    const n = r[key];
    if (n === 0) continue;
    // The very first backup kept is the full copy; every further one adds its changes.
    const deltas = points === 0 ? n - 1 : n;
    changed += deltas * (1 - (1 - rate) ** gapDays);
    points += n;
  }
  const [days, most] = points === 0 ? [0, 0] : ages(r);
  return { span: { points, days, most }, changed };
}

/** The prune options for `prune-job create`, e.g. `--keep-daily 14 --keep-weekly 4`. */
export function keepOptions(r: Retention): string {
  return (['last', 'daily', 'weekly', 'monthly', 'yearly'] as const)
    .filter((k) => r[k] > 0)
    .map((k) => `--keep-${k} ${r[k]}`)
    .join(' ');
}
