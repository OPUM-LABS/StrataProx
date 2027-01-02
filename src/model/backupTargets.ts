// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { planStorages, type PlanStorage } from './extraStorage.ts';
import { type BackupJob, type BackupTimes, type ProjectConfig, type Retention } from './schema.ts';

/**
 * Where the backups go: a backup server, the storages of the design a backup job writes to, and
 * the products that bring their own jobs. The file keeps the backup server and the products in
 * `backup.solution`; a storage is a target because a job names it. Pure.
 */

type Config = ProjectConfig;

/** The backup server as a storage of Proxmox VE, as StrataProx makes it. */
export const PBS_ID = 'pbs1';

const makes = (c: Config, what: 'pbs' | 'veeam' | 'other') =>
  c.backup.solution.split('+').includes(what);
export const usesPbs = (c: Config): boolean => makes(c, 'pbs');
export const usesVeeam = (c: Config): boolean => makes(c, 'veeam');
export const usesOther = (c: Config): boolean => makes(c, 'other');

/** Storages of the design that may hold backups, whether a job writes there or not. */
export const backupStorages = (c: Config): PlanStorage[] =>
  planStorages(c).filter((p) => p.content.includes('backup'));

/** The storage a job writes to; undefined = the backup server, or one the design does not know. */
export const storageOfJob = (c: Config, j: Pick<BackupJob, 'storage'>): PlanStorage | undefined =>
  backupStorages(c).find((p) => p.id === j.storage);

/** Storages that really get backups. */
export const storageTargets = (c: Config): PlanStorage[] => {
  const jobs = c.backup.jobs ?? [];
  return jobs.length === 0
    ? []
    : backupStorages(c).filter((p) => jobs.some((j) => j.storage === p.id));
};

export const hasBackup = (c: Config): boolean =>
  c.backup.solution !== 'none' || storageTargets(c).length > 0;

/** The backup server's name among the storages: on a cluster that was read it has its own. */
export const pbsStorageId = (c: Config): string => c.backup.pbsStorage ?? PBS_ID;

/** The one job a design starts with: everything, to the backup server. */
export const plainJob = (c: Config): BackupJob => ({
  ...{ schedule: c.backup.schedule, storage: pbsStorageId(c), all: true, guests: [] },
  ...{ pool: '', node: '', retention: null },
});

/** Every job of Proxmox VE in the design; Veeam and other products have their own. */
export const plannedJobs = (c: Config): BackupJob[] =>
  c.backup.jobs?.length ? c.backup.jobs : usesPbs(c) ? [plainJob(c)] : [];

/** Those that write to the backup server. */
export const pbsJobs = (c: Config): BackupJob[] =>
  usesPbs(c) ? plannedJobs(c).filter((j) => !storageOfJob(c, j)) : [];

/** How long a job's backups stay; null = the storage says it, and nobody told what. */
export const retentionOf = (c: Config, j: BackupJob): Retention | null =>
  j.retention ?? (storageOfJob(c, j) ? null : c.backup.retention);

export const DEFAULT_TIMES: BackupTimes = {
  ...{ prune: '02:00', gc: '03:00', verify: 'sat 05:00', sync: '05:00' },
};
export const timesOf = (c: Config): BackupTimes => ({ ...DEFAULT_TIMES, ...c.backup.times });

/**
 * On a storage every backup is a full copy, so fewer of them stay. Still four weeks: a mistake is
 * often noticed late.
 */
export const STORAGE_RETENTION: Retention = { last: 0, daily: 7, weekly: 4, monthly: 0, yearly: 0 };
/** Beside a backup server, a storage gets one copy a week. */
export const WEEKLY_RETENTION: Retention = { last: 0, daily: 0, weekly: 4, monthly: 0, yearly: 0 };

/** Without what says no more than a design says anyway. */
export function tidyBackup(c: Config): Config {
  const { jobs, times, ...rest } = c.backup;
  const only = jobs?.length === 1 ? jobs[0]! : null;
  const plain =
    only !== null &&
    usesPbs(c) &&
    only.all &&
    !only.guests.length &&
    !only.node &&
    !only.retention &&
    only.storage === pbsStorageId(c);
  const moved = times && Object.entries(DEFAULT_TIMES).some(([k, v]) => times[k as 'gc'] !== v);
  return {
    ...c,
    backup: {
      ...rest,
      ...(plain ? { schedule: only.schedule } : jobs?.length ? { jobs } : {}),
      ...(moved ? { times } : {}),
    },
  };
}

/** A storage that is gone, or holds no backups any more, takes its jobs with it. */
export function withoutLostJobs(before: Config, after: Config): Config {
  const { jobs } = after.backup;
  if (!jobs?.length) return after;
  const was = new Set(backupStorages(before).map((p) => p.id));
  const is = new Set(backupStorages(after).map((p) => p.id));
  const left = jobs.filter((j) => !was.has(j.storage) || is.has(j.storage));
  return left.length === jobs.length
    ? after
    : tidyBackup({ ...after, backup: { ...after.backup, jobs: left } });
}

/** Another product that keeps the backups in another building by itself. */
export const productAway = (c: Config): boolean =>
  c.backup.productAway === true && usesOther(c) && !usesPbs(c) && !usesVeeam(c);
/** A copy of the guests is in another place: a second one, or the only one is there already. */
export const backupsAway = (c: Config): boolean =>
  (hasBackup(c) && c.backup.offsiteCopy) ||
  (usesPbs(c) && c.backup.pbsPlacement === 'remote') ||
  productAway(c);
