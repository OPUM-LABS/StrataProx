// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { buildChangePlan } from '../engine/changePlan.ts';
import { knownDead } from '../engine/deadServer.ts';
import type { Locale } from '../i18n/types.ts';
import type { Change, ProjectData } from '../model/schema.ts';

type Project = Pick<ProjectData, 'config' | 'servers' | 'guests' | 'change'>;

/**
 * What somebody has to have at hand before a dead server is replaced: new disks for the system
 * where guests are on the old ones. Known before the change begins, so that it is said in time.
 */
export function repairNeeds(
  p: Project,
  node: number,
  locale: Locale,
): { count: number; item: string }[] {
  const open =
    p.change?.repair?.kind === 'server' && p.change.repair.node === node ? p.change : null;
  const before = open?.before ?? p.config;
  const known = open?.known ?? knownDead(before, p.servers, node);
  // Only to ask the plan: nobody has begun it, so it has no name and is never kept.
  const change: Change = open ?? {
    ...{ name: '', startedAt: new Date(0).toISOString(), before, guests: p.guests },
    ...{ repair: { kind: 'server', node }, ...(known && { known }) },
  };
  const plan = buildChangePlan(p.config, change, locale, p.servers, undefined, p.guests);
  return plan.order.filter((l) => l.id === 'boot-new').map(({ count, item }) => ({ count, item }));
}
