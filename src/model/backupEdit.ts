// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { planStorages } from './extraStorage.ts';
import { withoutStorage } from './storageEdit.ts';
import { newExtraStorage, canAddExtra } from './extraStorage.ts';
import {
  backupStorages,
  pbsStorageId,
  plainJob,
  plannedJobs,
  STORAGE_RETENTION,
  storageOfJob,
  storageTargets,
  tidyBackup,
  timesOf,
  usesOther,
  usesPbs,
  usesVeeam,
  WEEKLY_RETENTION,
} from './backupTargets.ts';
import {
  MAX_BACKUP_JOBS,
  type BackupJob,
  type BackupSolution,
  type BackupTimes,
  type ProjectConfig,
  type Retention,
} from './schema.ts';

/** Edits of the Backup page: targets come and go, jobs name what goes where. Pure. */

type Config = ProjectConfig;
export type Product = 'pbs' | 'veeam' | 'other';

const withBackup = (c: Config, patch: Partial<Config['backup']>): Config =>
  tidyBackup({ ...c, backup: { ...c.backup, ...patch } });

const solutionOf = (pbs: boolean, veeam: boolean, other: boolean): BackupSolution =>
  pbs ? (veeam ? 'pbs+veeam' : other ? 'pbs+other' : 'pbs') : veeam ? 'veeam' : other ? 'other' : 'none'; // prettier-ignore

/** Why a product cannot be added, or null. Beside a backup server there is one product at most. */
export function productBlocked(c: Config, what: Product): 'there' | 'oneProduct' | null {
  if (what === 'pbs') return usesPbs(c) ? 'there' : null;
  if (what === 'veeam' ? usesVeeam(c) : usesOther(c)) return 'there';
  return usesVeeam(c) || usesOther(c) ? 'oneProduct' : null;
}

export function withProduct(c: Config, what: Product): Config {
  if (productBlocked(c, what)) return c;
  const solution = solutionOf(
    what === 'pbs' || usesPbs(c),
    what === 'veeam' || usesVeeam(c),
    what === 'other' || usesOther(c),
  );
  // Jobs to a storage stay; the backup server gets the one it starts with.
  const jobs = what === 'pbs' && c.backup.jobs?.length ? [plainJob(c), ...c.backup.jobs] : null;
  return withBackup(c, { solution, ...(jobs ? { jobs } : {}) });
}

/** Without the backup server or a product; its jobs go with it. */
export function withoutProduct(c: Config, what: Product): Config {
  const solution = solutionOf(
    what !== 'pbs' && usesPbs(c),
    what !== 'veeam' && usesVeeam(c),
    what !== 'other' && usesOther(c),
  );
  const jobs = what === 'pbs' ? c.backup.jobs?.filter((j) => storageOfJob(c, j)) : c.backup.jobs;
  const next = withBackup(c, { solution, ...(jobs ? { jobs } : {}) });
  if (solution !== 'none' || storageTargets(next).length > 0) return next;
  return { ...next, backup: { ...next.backup, offsiteCopy: false } };
}

/** An ID of its own, so a script finds the job again and never makes it twice. */
function freeJobId(c: Config): string {
  const taken = new Set((c.backup.jobs ?? []).map((j) => j.id));
  for (let i = 2; ; i++) if (!taken.has(`strataprox-${i}`)) return `strataprox-${i}`;
}

export const canAddJob = (c: Config): boolean => plannedJobs(c).length < MAX_BACKUP_JOBS;

const jobTo = (c: Config, storage: string): BackupJob => {
  const beside = plannedJobs(c).length > 0;
  return {
    id: freeJobId(c),
    schedule: beside ? 'sun 10:00' : '21:00',
    ...{ storage, all: true, guests: [], pool: '', node: '' },
    retention: beside ? WEEKLY_RETENTION : STORAGE_RETENTION,
  };
};

/** A storage of the design becomes a target: it gets a job. */
export function withStorageTarget(c: Config, id: string): Config {
  if (!backupStorages(c).some((p) => p.id === id) || !canAddJob(c)) return c;
  return withBackup(c, { jobs: [...plannedJobs(c), jobTo(c, id)] });
}

export const canAddNas = (c: Config): boolean => canAddExtra(c) && canAddJob(c);

/** A NAS for backups: a storage of the design like any other, and a job that writes there. */
export function withBackupNas(c: Config): Config {
  if (!canAddNas(c)) return c;
  const nas = { ...newExtraStorage(c, 'shared-file'), content: ['backup' as const] };
  const next = { ...c, storage: { ...c.storage, extra: [...c.storage.extra, nas] } };
  return withStorageTarget(next, nas.id);
}

/**
 * No more backups to a storage; the storage itself stays in the design, unless it is a NAS planned
 * for the backups and nothing else.
 */
export const withoutStorageTarget = (c: Config, id: string): Config => {
  const left = withBackup(c, { jobs: plannedJobs(c).filter((j) => j.storage !== id) });
  const p = planStorages(left).find((x) => x.id === id);
  const only = p?.kind === 'shared-file' && !p.main && p.content.join() === 'backup';
  const next = p && only && !c.meta.running ? withoutStorage(left, p) : left;
  return next.backup.solution !== 'none' || storageTargets(next).length > 0
    ? next
    : { ...next, backup: { ...next.backup, offsiteCopy: false } };
};

/** One more job, to the backup server or else to the first storage that gets backups. */
export function withNewJob(c: Config): Config {
  if (!canAddJob(c)) return c;
  const first = storageTargets(c)[0];
  if (!usesPbs(c) && !first) return c;
  const job = jobTo(c, usesPbs(c) ? pbsStorageId(c) : first!.id);
  const own = usesPbs(c) ? { ...job, retention: null } : job;
  return withBackup(c, { jobs: [...plannedJobs(c), own] });
}

export function withJob(c: Config, at: number, patch: Partial<BackupJob>): Config {
  const jobs = plannedJobs(c).map((j, i) => {
    if (i !== at) return j;
    const next = { ...j, ...patch };
    // The backup server keeps its own rule; a storage needs one in the job.
    if (patch.storage === undefined || patch.storage === j.storage) return next;
    return {
      ...next,
      retention: storageOfJob(c, next) ? (j.retention ?? STORAGE_RETENTION) : null,
    };
  });
  return withBackup(c, { jobs });
}

/** The only job of a target goes with the target. */
export const canRemoveJob = (c: Config): boolean => plannedJobs(c).length > 1;

export const withoutJob = (c: Config, at: number): Config =>
  canRemoveJob(c) ? withBackup(c, { jobs: plannedJobs(c).filter((_, i) => i !== at) }) : c;

/** How long the backups of a job stay: on the backup server it is one rule for all of them. */
export function withRetention(c: Config, at: number, retention: Retention): Config {
  const j = plannedJobs(c)[at];
  if (!j) return c;
  return j.retention || storageOfJob(c, j)
    ? withJob(c, at, { retention })
    : withBackup(c, { retention });
}

export const withTime = (c: Config, what: keyof BackupTimes, at: string): Config =>
  withBackup(c, { times: { ...timesOf(c), [what]: at } });
