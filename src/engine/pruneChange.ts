// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { MESSAGES } from '../i18n/messages.ts';
import type { Locale } from '../i18n/types.ts';
import type { BackupServerFacts } from '../model/backupFacts.ts';
import type { ProjectConfig, Retention } from '../model/schema.ts';
import { keepText } from './backupJobs.ts';
import { keepOptions } from './backupSize.ts';
import { ownDatastore } from './backupServerView.ts';

/**
 * How long backups stay, changed on a backup server that runs. Its own rule may keep more than the
 * design says, and a rule that keeps less deletes backups the same night. So the rule that is
 * there is told first, the command never keeps less than it, and less is a line of its own that
 * somebody has to choose. Pure.
 */

const LEVELS = ['last', 'daily', 'weekly', 'monthly', 'yearly'] as const;
const CLI = 'proxmox-backup-manager prune-job';

export interface PruneChange {
  /** What it means, before the rest of the step. */
  detail: string;
  commands: string[];
}

/** An option that is left out stays as it was, so one that goes has to be deleted. */
const setTo = (id: string, now: Retention, then: Retention) =>
  [
    `${CLI} update ${id}`,
    keepOptions(then),
    ...LEVELS.filter((l) => now[l] > 0 && then[l] === 0).map((l) => `--delete keep-${l}`),
  ]
    .filter(Boolean)
    .join(' ');

export function pruneChange(
  target: ProjectConfig,
  server: BackupServerFacts | undefined,
  locale: Locale,
): PruneChange {
  const t = MESSAGES[locale].engine.change.prune;
  const wanted = target.backup.retention;
  const words = (r: Retention) => keepText(r, locale);
  // What Proxmox VE deletes itself is gone, whatever the backup server would keep.
  const own = (target.backup.jobs ?? []).find((j) =>
    LEVELS.some((l) => (j.retention?.[l] ?? 0) > 0),
  )?.retention;
  const jobsToo = own ? ` ${t.jobsToo(words(own))}` : '';
  const store = server && ownDatastore(target, server);
  const list = `${CLI} list   ${t.list}`;
  if (!server || !store)
    return {
      detail: `${t.unknown}${jobsToo}`,
      commands: [list, `${CLI} update <JOB> ${keepOptions(wanted)}   ${t.onlyMore}`],
    };
  const rules = server.jobs.filter(
    (j) => j.kind === 'prune' && j.store === store.name && j.schedule !== '',
  );
  const deletes = rules.filter((j) => j.keep && Object.values(j.keep).some((n) => n > 0));
  if (deletes.length === 0)
    return {
      detail: `${t.keepsAll(server.host, words(wanted))}${jobsToo}`,
      commands: [
        list,
        t.onPurpose,
        `# ${CLI} create keep --store ${store.name} --schedule '02:00' ${keepOptions(wanted)}`,
      ],
    };
  const [rule] = deletes;
  if (deletes.length > 1 || rule!.part)
    return {
      detail: `${t.several(server.host, deletes.length)}${jobsToo}`,
      commands: [
        list,
        ...deletes.map((j) => `#   ${j.id}: ${words(j.keep!)}`),
        `${CLI} update <JOB> ${keepOptions(wanted)}   ${t.onlyMore}`,
      ],
    };
  const now = rule!.keep!;
  const most = Object.fromEntries(
    LEVELS.map((l) => [l, Math.max(now[l], wanted[l])]),
  ) as unknown as Retention;
  const less = LEVELS.some((l) => wanted[l] < now[l]);
  const same = LEVELS.every((l) => most[l] === now[l]);
  return {
    detail: `${t.today(server.host, words(now), words(most))}${less ? ` ${t.less(words(wanted))}` : ''}${jobsToo}`,
    commands: [
      list,
      ...(same ? [] : [setTo(rule!.id, now, most)]),
      ...(less ? [t.onPurpose, `# ${setTo(rule!.id, now, wanted)}`] : []),
    ],
  };
}
