import { nicSummary } from '../../engine/inventory.ts';
import { planForNode } from '../../engine/networkGenerator.ts';
import { allNodes } from '../../engine/networkRenderer.ts';
import { uplinksOf } from '../../engine/switchFailure.ts';
import { useNetworkPlan } from '../../engine/useNetworkPlan.ts';
import { useLocale, useT } from '../../i18n/index.ts';
import { without } from '../../lib/records.ts';
import { configForNode, nodesWithOwnPorts } from '../../model/nicNames.ts';
import { useProject } from '../../store/projectStore.ts';
import { OwnServers } from './OwnServers.tsx';

/** Servers of an imported cluster with other ports, or the same ones used differently (v1.35). */
export function OwnPorts() {
  const config = useProject((s) => s.config);
  const updateNetwork = useProject((s) => s.updateNetwork);
  const base = useNetworkPlan();
  const locale = useLocale();
  const t = useT();
  const o = t.wizard.ownServers;
  const own = new Set(nodesWithOwnPorts(config));
  const rows = allNodes(config)
    .filter((n) => own.has(n.index))
    .map((n) => {
      const plan = planForNode(config, n.index, base);
      const uplinks = uplinksOf(plan);
      const used = new Set(uplinks.flatMap((l) => l.members.map((m) => m.name)));
      const idle = plan.nics.filter((x) => !used.has(x.name) && !plan.mesh?.ports.includes(x.name));
      return {
        node: n.index,
        host: n.hostname,
        lines: [
          nicSummary(configForNode(config, n.index).network.nicGroups, locale),
          ...uplinks.map((l) =>
            o.link(
              l.kind === 'bond'
                ? `${l.name} (${l.members.map((m) => m.name).join(' + ')})`
                : l.name,
              [
                ...new Set(
                  plan.assignments
                    .filter((a) => a.link === l.name)
                    .map((a) => t.common.labels.trafficRole[a.role]),
                ),
              ].join(', '),
            ),
          ),
          ...(idle.length ? [o.unused(idle.map((x) => x.name).join(', '))] : []),
        ],
      };
    });
  return (
    <OwnServers
      title={o.ports}
      note={o.portsNote}
      field="network.nodePorts"
      rows={rows}
      onReset={(node) => updateNetwork({ nodePorts: without(config.network.nodePorts, node) })}
    />
  );
}
