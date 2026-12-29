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
  const what = roles.length ? roles.join(', ') : s.unused;
  return link.kind === 'bond' ? `${link.name} · ${what}` : what;
}
