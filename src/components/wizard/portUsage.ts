// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import type { NetworkPlan } from '../../engine/networkGenerator.ts';
import type { Messages } from '../../i18n/index.ts';

/** What a NIC carries in the plan, e.g. “bond1 · Ceph public, Migration”. */
export function portUsage(plan: NetworkPlan, nicName: string, t: Messages): string {
  const s = t.wizard.nicNames;
  if (plan.mesh?.ports.includes(nicName)) return s.meshPort;
  const link = plan.links.find((l) => l.members.some((m) => m.name === nicName));
  if (!link) return s.unused;
  const roles = [
    ...new Set(
      plan.assignments
        .filter((a) => a.link === link.name)
        .map((a) => t.common.labels.trafficRole[a.role]),
    ),
  ];
  // A further bridge has no network of the servers, and is in use all the same.
  const more = link.purposes.includes('bridge') ? [link.bridge ?? ''] : [];
  const all = [...roles, ...more, ...(link.to ? [t.engine.router.box.router] : [])];
  const what = all.length ? all.join(', ') : s.unused;
  return link.kind === 'bond' ? `${link.name} · ${what}` : what;
}
