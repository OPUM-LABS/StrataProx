// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { healthLines } from '../engine/changeChecks.ts';
import { buildChangePlan } from '../engine/changePlan.ts';
import { knownDead } from '../engine/deadServer.ts';
import type { PlanStep } from '../engine/deploymentPlan.ts';
import { allNodes } from '../engine/networkRenderer.ts';
import type { Locale } from '../i18n/types.ts';
import type { ProjectData } from '../model/schema.ts';

/**
 * The step that puts the disks of a server into Ceph, for one whose replacement is finished: with
 * the names of the servers, and with the disks that must not be erased. It belongs to no change.
 */
export function osdSteps(
  p: Pick<ProjectData, 'config' | 'servers' | 'guests'>,
  now: number,
  locale: Locale,
): { host: string; step: PlanStep }[] {
  const lines = healthLines(p.config, p.servers, locale, { daily: true });
  return lines.flatMap(({ help, host }) => {
    const node = help === 'osdsMissing' ? allNodes(p.config).find((n) => n.hostname === host) : undefined; // prettier-ignore
    if (!node) return [];
    const known = knownDead(p.config, p.servers, node.index);
    const plan = buildChangePlan(
      p.config,
      {
        ...{ name: '', startedAt: new Date(now).toISOString(), before: p.config, guests: p.guests },
        ...{ repair: { kind: 'server', node: node.index }, ...(known && { known }) },
      },
      locale,
      p.servers,
      undefined,
      p.guests,
    );
    const step = plan.change.find((s) => s.id === `change.ceph.${node.hostname}`);
    return step ? [{ host: node.hostname, step }] : [];
  });
}
