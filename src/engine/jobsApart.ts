// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { MESSAGES } from '../i18n/messages.ts';
import type { Locale } from '../i18n/types.ts';
import { plannedJobs, retentionOf, storageOfJob } from '../model/backupTargets.ts';
import type { BackupJob, ProjectConfig } from '../model/schema.ts';
import { currentReads, type ServerFacts } from '../model/serverFacts.ts';
import { keepText } from './backupJobs.ts';

/**
 * Where the backup jobs on the servers differ from those of the design. Until round 30 nobody compared
 * them: a change of a job counted as done once it was ticked, and the papers printed its new time. Pure.
 */

const ids = (j: BackupJob) => [...j.guests].sort((a, b) => a - b).join();
/** Whom it saves, as one word to compare. */
const whom = (j: BackupJob) =>
  `${j.all ? 'all but' : j.pool ? `pool ${j.pool}` : 'only'} ${ids(j)} ${j.node}`;

/** In words, one line for each job; null = no read tells. */
export function jobsApart(
  config: ProjectConfig,
  servers: Record<string, ServerFacts>,
  locale: Locale,
): string[] | null {
  const read = Object.values(currentReads(servers))
    .filter((f) => f.backupJobs)
    .sort((a, b) => b.collectedAt.localeCompare(a.collectedAt))[0]?.backupJobs;
  const planned = plannedJobs(config);
  if (!read) return null;
  const t = MESSAGES[locale].engine.verify.jobs;
  const left = [...read];
  const take = (fits: (j: BackupJob) => boolean) => {
    const i = left.findIndex(fits);
    return i < 0 ? undefined : left.splice(i, 1)[0];
  };
  // By its name first, as two of them can run at the same time.
  const pairs = planned.map((job) => [job, job.id ? take((j) => j.id === job.id) : undefined] as const); // prettier-ignore
  return pairs.flatMap(([job, named]) => {
    const real = named ?? take((j) => whom(j) === whom(job)) ?? take(() => true);
    const name = job.id ?? real?.id ?? t.theJob;
    if (!real) return [t.missing(name)];
    const keep = retentionOf(config, job);
    const apart = [
      real.schedule !== job.schedule && t.time(real.schedule, job.schedule),
      whom(real) !== whom(job) && t.whom,
      // Of a job to the backup server the design does not say what its storage is called there.
      storageOfJob(config, job) && real.storage !== job.storage && t.storage(real.storage, job.storage), // prettier-ignore
      // A job that says nothing leaves it to the backup server.
      keep && real.retention && keepText(real.retention, locale) !== keepText(keep, locale) && t.keep(keepText(real.retention, locale), keepText(keep, locale)), // prettier-ignore
    ].filter((x) => x !== false && x !== null && x !== '' && x !== undefined) as string[];
    return apart.length > 0 ? [t.apart(name, apart.join('; '))] : [];
  });
}
