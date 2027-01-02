// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { operationOf } from '../lib/operation.ts';
import type { Locale } from '../i18n/types.ts';
import type { ProjectData } from '../model/schema.ts';
import { currentReads } from '../model/serverFacts.ts';
import { checkOfRunning, isOpenWarning } from './designCheck.ts';

/**
 * What the last read says against a task that somebody is about to tick as in order: “Check the disks”
 * was taken without a word while three disks had errors (round 30). Empty = nothing. Pure.
 */
export function taskAgainst(
  stepId: string,
  project: ProjectData,
  now: number,
  locale: Locale,
): string[] {
  const servers = project.servers ?? {};
  if (Object.keys(currentReads(servers)).length === 0) return [];
  switch (stepId) {
    case 'operate.disk-health':
      return checkOfRunning({ ...project, servers }, locale)
        .findings.filter((f) => f.ruleId === 'live.ssd-wear' && isOpenWarning(f))
        .flatMap((f) => f.items?.map((i) => `${i.name}: ${i.note}`) ?? [f.title]);
    case 'operate.backup-check':
    case 'operate.pbs-check':
      return operationOf({ ...project, servers }, now, locale)
        .backups.filter((l) => l.state === 'fail')
        .map((l) => l.text);
    case 'operate.ceph-health':
      return operationOf({ ...project, servers }, now, locale)
        .health.filter((l) => l.state === 'fail' && (l.help === 'ceph' || l.help === 'osdsMissing'))
        .map((l) => l.text);
    default:
      return [];
  }
}
