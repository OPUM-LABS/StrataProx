// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { pbsStorageId, plainJob } from '../model/backupTargets.ts';
import type { BackupJob, ProjectConfig } from '../model/schema.ts';
import { currentReads, type LiveGuest, type ServerFacts } from '../model/serverFacts.ts';
import { jobCommand } from './backupJobs.ts';
import { guestsRead } from './guestCover.ts';

/**
 * Guests that no backup job includes, and the way into one: the job that names its guests gets
 * them as well; where every job is for all guests or for a pool, somebody left these out there, so
 * they get a job of their own like it. What the job has already is asked on the server, as the list
 * here is as old as the last read. Pure.
 */

export type Uncovered = Pick<LiveGuest, 'id' | 'name' | 'type' | 'node'>;

type Reads = { servers: Record<string, ServerFacts> };
const newestFirst = ({ servers }: Reads) =>
  Object.values(currentReads(servers)).sort((a, b) => b.collectedAt.localeCompare(a.collectedAt));

/** As the last read says; empty also when it does not tell. */
export const uncoveredGuests = (project: Reads): Uncovered[] =>
  (guestsRead(newestFirst(project)) ?? []).filter((g) => g.check?.backup === false);

/** The job StrataProx makes for them. */
export const OWN_JOB = 'strataprox-more';

export interface CoverWay {
  /** `add`: into this job. `new`: this one is made. */
  way: 'add' | 'new';
  job: BackupJob;
  /** The one job the design has without naming it, when the servers have one. */
  beside?: BackupJob;
}

/** null = nobody knows a storage for the backups. */
export function coverWay(project: Reads & { config: ProjectConfig }): CoverWay | null {
  const { config } = project;
  const jobs = config.backup.jobs ?? [];
  // A job for one server leaves out a guest that moves.
  const named = jobs.filter((j) => j.id && !j.all && !j.pool && !j.node && j.guests.length > 0);
  const most = named.sort((a, b) => b.guests.length - a.guests.length)[0];
  if (most) return { way: 'add', job: most };
  const own = { id: OWN_JOB, all: false, pool: '', node: '', guests: [] };
  if (jobs[0]) return { way: 'new', job: { ...jobs[0], ...own } };
  const stores = newestFirst(project).flatMap((f) => f.storages.filter((s) => s.type === 'pbs').map((s) => s.id)); // prettier-ignore
  const planned = pbsStorageId(config);
  const storage = stores.includes(planned) ? planned : stores[0];
  if (!storage) return null;
  const there = newestFirst(project).find((f) => f.setup)?.setup?.backupJobs ?? 0;
  return {
    way: 'new',
    job: { ...own, schedule: config.backup.schedule, storage, retention: null },
    ...(there > 0 && { beside: plainJob(config) }),
  };
}

const at = (job: BackupJob) => `/cluster/backup/${job.id}`;
/** Prints the guests a job names; fails when the job is gone or names none. */
export const idsOfJob = (job: BackupJob): string =>
  `pvesh get ${at(job)} --output-format json | perl -MJSON::PP -0777 -ne 'print decode_json($_)->{vmid} || exit 1'`;

/** To run by hand. Without the list that is there now, nothing is written. */
export function coverCommand({ way, job }: CoverWay, ids: readonly number[]): string {
  if (way === 'new') return jobCommand({ ...job, guests: [...ids] });
  return `old=$(${idsOfJob(job)}) && pvesh set ${at(job)} --vmid "$old,${ids.join(',')}"`;
}

/** The design with them in it, as the servers have it from now on. */
export function withCovered(
  config: ProjectConfig,
  way: CoverWay,
  ids: readonly number[],
  /** When, so that nobody is alarmed about them before the job has run. */
  now: Date = new Date(),
): ProjectConfig {
  const jobs = config.backup.jobs ?? [];
  const guests = [...new Set([...way.job.guests, ...ids])].sort((a, b) => a - b);
  const job = { ...way.job, guests };
  const all = jobs.length === 0 && way.beside ? [way.beside] : jobs;
  const next = way.way === 'add' ? jobs.map((j) => (j.id === job.id ? job : j)) : [...all, job];
  const at = now.toISOString();
  const recent = Object.entries(config.backup.joined ?? {}).filter(([, d]) => now.getTime() - Date.parse(d) < 14 * 86_400_000); // prettier-ignore
  const joined = Object.fromEntries([...recent, ...ids.map((id) => [String(id), at] as const)]);
  return { ...config, backup: { ...config.backup, jobs: next, joined } };
}
