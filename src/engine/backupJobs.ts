// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { MESSAGES } from '../i18n/messages.ts';
import type { Locale } from '../i18n/types.ts';
import type { Guest } from '../model/guests.ts';
import {
  BackupJobSchema,
  MAX_BACKUP_JOBS,
  type BackupJob,
  type ProjectConfig,
  type Retention,
} from '../model/schema.ts';

/**
 * The backup jobs an imported cluster really has (PLAN.md v1.35): read from jobs.cfg, put into
 * words and written as commands. Without any, the plan has one job for all guests. Pure.
 */

const LEVELS = ['last', 'daily', 'weekly', 'monthly', 'yearly'] as const;

const ids = (list: string | undefined) =>
  [...new Set((list ?? '').split(/[,;\s]+/).map(Number))].filter((id) => id >= 100);

/** `prune-backups` of a job or a storage; null = not set, all 0 = everything is kept. */
export function readRetention(prune: string | undefined): Retention | null {
  if (!prune) return null;
  const keep = new Map(
    [...prune.matchAll(/keep-(\w+)=(\d+)/g)].map((m) => [m[1]!, Number(m[2])] as const),
  );
  const [last, daily, weekly, monthly, yearly] = LEVELS.map((l) =>
    Math.min(999, keep.get(l) ?? 0),
  ) as [number, number, number, number, number];
  const r = { last, daily, weekly, monthly, yearly };
  // `keep-hourly` alone has no place here: better nothing than “keeps all”.
  return Object.values(r).some((n) => n > 0) || keep.get('all') === 1 ? r : null;
}

/** One job as the cluster has it; null when the project cannot hold it. */
export function readJob(props: Record<string, string>, id?: string): BackupJob | null {
  const all = props.all === '1';
  const known = BackupJobSchema.shape.id.safeParse(id);
  const parsed = BackupJobSchema.safeParse({
    ...(known.success && known.data ? { id: known.data } : {}),
    schedule: props.schedule ?? '',
    storage: props.storage ?? '',
    all,
    guests: ids(all ? props.exclude : props.vmid),
    pool: props.pool ?? '',
    node: props.node ?? '',
    retention: readRetention(props['prune-backups']),
  });
  return parsed.success ? parsed.data : null;
}

/** Nothing but what the plan's own single job does: every guest, on every server. */
export const isPlainJob = (j: BackupJob): boolean => j.all && !j.guests.length && !j.node;

/** The jobs to keep beside the plan's schedule; undefined when its one job says it all. */
export const jobsToKeep = (jobs: BackupJob[]): BackupJob[] | undefined =>
  jobs.length === 0 || (jobs.length === 1 && isPlainJob(jobs[0]!))
    ? undefined
    : jobs.slice(0, MAX_BACKUP_JOBS);

export const backupJobsOf = (config: ProjectConfig): BackupJob[] => config.backup.jobs ?? [];

/** Which guests a job saves, by name where the project knows them. */
export function jobGuests(
  job: BackupJob,
  guests: readonly Pick<Guest, 'id' | 'name'>[],
  locale: Locale = 'en',
): string {
  const t = MESSAGES[locale].engine.backupJobs;
  const names = new Map(guests.map((g) => [g.id, g.name]));
  const list = job.guests.map((id) => names.get(id) || String(id)).join(', ');
  const what = job.all
    ? job.guests.length
      ? t.allBut(list)
      : t.all
    : job.pool
      ? t.pool(job.pool)
      : t.some(job.guests.length, list || '–');
  return job.node ? t.onNode(what, job.node) : what;
}

/** `14 daily, 4 weekly`, or that nothing is deleted. */
export function keepText(r: Retention, locale: Locale = 'en'): string {
  const t = MESSAGES[locale].engine.backupJobs;
  return (
    LEVELS.filter((l) => r[l] > 0)
      .map((l) => t.keep[l](r[l]))
      .join(', ') || t.keepAll
  );
}

export const jobKeep = (job: BackupJob, locale: Locale = 'en'): string =>
  job.retention
    ? keepText(job.retention, locale)
    : MESSAGES[locale].engine.backupJobs.keepElsewhere;

/** The command that creates the job. */
export function jobCommand(job: BackupJob): string {
  const r = job.retention;
  const keep =
    r &&
    (LEVELS.filter((l) => r[l] > 0)
      .map((l) => `keep-${l}=${r[l]}`)
      .join(',') ||
      'keep-all=1');
  return [
    `pvesh create /cluster/backup${job.id ? ` --id ${job.id}` : ''} --schedule '${job.schedule}'`,
    job.storage && `--storage ${job.storage}`,
    job.all
      ? `--all 1${job.guests.length ? ` --exclude ${job.guests.join(',')}` : ''}`
      : job.pool
        ? `--pool ${job.pool}`
        : `--vmid ${job.guests.join(',')}`,
    job.node && `--node ${job.node}`,
    keep && `--prune-backups ${keep}`,
    "--mode snapshot --enabled 1 --notes-template '{{guestname}}'",
  ]
    .filter(Boolean)
    .join(' ');
}

/** No job names this guest any more; one for this guest alone goes, unless it is the only job. */
export function withoutJobGuest(c: ProjectConfig, id: number): ProjectConfig {
  const { jobs } = c.backup;
  if (!jobs?.some((j) => j.guests.includes(id))) return c;
  const next = jobs
    .map((j) => (j.guests.includes(id) ? { ...j, guests: j.guests.filter((g) => g !== id) } : j))
    .filter((j, i) => jobs[i]!.guests.length === j.guests.length || j.all || j.pool || j.guests.length > 0); // prettier-ignore
  return { ...c, backup: { ...c.backup, jobs: next.length > 0 ? next : jobs } };
}
