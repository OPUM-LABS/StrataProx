import { ChevronRight } from 'lucide-react';
import { useMemo, useState } from 'react';
import { useT, type Messages } from '../../i18n/index.ts';
import { useExpert } from '../../lib/expert.ts';
import type { ParseResult } from '../../lib/parsers.ts';
import { NIC_SPEED_LABEL } from '../../model/derive.ts';
import {
  nicNameConflict,
  namedNics,
  nodesWithOwnNicNames,
  nodesWithOwnPorts,
  type NamedNic,
} from '../../model/nicNames.ts';
import { IfaceNameSchema } from '../../model/schema.ts';
import { useNetworkPlan } from '../../engine/useNetworkPlan.ts';
import { planForNode, type NetworkPlan } from '../../engine/networkGenerator.ts';
import { allNodes } from '../../engine/networkRenderer.ts';
import { useProject } from '../../store/projectStore.ts';
import { Commands } from '../ui/Commands.tsx';
import { ServerPick, type ServerChoice } from '../ui/ServerPick.tsx';
import { ValidatedInput } from '../ui/ValidatedInput.tsx';

/** What a NIC carries in the plan, e.g. “bond1 · Ceph public, Migration”. */
function usage(plan: NetworkPlan, nicName: string, t: Messages): string {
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

/** What the network ports are called on the servers, for all of them or one. */
export function NicNames() {
  const expert = useExpert();
  const config = useProject((s) => s.config);
  const setNicName = useProject((s) => s.setNicName);
  const setNodeNicName = useProject((s) => s.setNodeNicName);
  const basePlan = useNetworkPlan();
  const nodes = useMemo(() => allNodes(config), [config]);
  // Servers with ports of their own have names of their own; the others share the common ones.
  const apart = useMemo(() => new Set(nodesWithOwnPorts(config)), [config]);
  const shared = nodes.filter((n) => !apart.has(n.index));
  // 0 = the common names; otherwise a 1-based node number.
  const [selected, setSelected] = useState(0);
  const first = shared.length > 0 ? 0 : nodes[0]!.index;
  const node = selected > nodes.length || selected === 0 ? first : selected;
  const nics = useMemo(() => namedNics(config, node || undefined), [config, node]);
  const plan = useMemo(
    () => (node ? planForNode(config, node, basePlan) : basePlan),
    [config, node, basePlan],
  );
  const customised = useMemo(() => new Set(nodesWithOwnNicNames(config)), [config]);
  const pve9 = config.meta.pveVersion === 9;
  const t = useT();
  const s = t.wizard.nicNames;

  const parserFor =
    (nic: NamedNic) =>
    (text: string): ParseResult<string> => {
      const name = text.trim();
      if (name === '') return { ok: true, value: '' };
      const r = IfaceNameSchema.safeParse(name);
      if (!r.success) return { ok: false, error: r.error.issues[0]?.message ?? 'Invalid name' };
      const conflict = nicNameConflict(name, nic, nics);
      return conflict ? { ok: false, error: conflict } : { ok: true, value: name };
    };

  const mark = (
    <>
      <span className="ml-1 text-accent-700 dark:text-accent-400" aria-hidden>
        •
      </span>
      <span className="sr-only">{s.ownNames}</span>
    </>
  );
  // The only one with the common ports: these are simply its names.
  const alone = shared.length === 1 ? shared[0]!.hostname : null;
  const choices: ServerChoice[] = [
    ...(shared.length === 0
      ? []
      : apart.size === 0
        ? [{ key: 0, label: s.allNodes, words: true }]
        : [{ key: 0, label: shared.map((n) => n.hostname).join(', ') }]),
    ...nodes
      .filter((n) => !(alone && n.hostname === alone))
      .map((n) => ({
        ...{ key: n.index, label: n.hostname },
        ...(customised.has(n.index) ? { mark } : {}),
      })),
  ];

  return (
    <div data-field="network.nicNames" className="flex flex-col gap-4">
      <p className="text-sm text-slate-600 dark:text-slate-400">
        {pve9 ? s.descriptionPve9 : s.descriptionPve8}
      </p>
      {nodes.length > 1 && (
        <ServerPick label={s.namesFor} choices={choices} value={node} onChange={setSelected} />
      )}
      {node > 0 && (
        <p className="text-xs text-slate-600 dark:text-slate-400">
          {(apart.has(node) ? s.ownPortsNote : s.nodeNote)(nodes[node - 1]!.hostname)}
        </p>
      )}

      <div className="overflow-x-auto">
        <table className="w-full min-w-[32rem] text-sm">
          <thead>
            <tr className="border-b border-slate-200 text-left text-xs text-slate-600 dark:border-slate-800 dark:text-slate-400">
              <th scope="col" className="py-1.5 pr-3 font-medium">
                {s.colNic}
              </th>
              <th scope="col" className="py-1.5 pr-3 font-medium">
                {s.colSpeed}
              </th>
              <th scope="col" className="py-1.5 pr-3 font-medium">
                {s.colUsedFor}
              </th>
              <th scope="col" className="py-1.5 font-medium">
                {node
                  ? s.colNameOn(nodes[node - 1]!.hostname)
                  : alone && nodes.length > 1
                    ? s.colNameOn(alone)
                    : s.colNameOnHost}
              </th>
            </tr>
          </thead>
          <tbody>
            {nics.map((nic) => (
              <tr
                key={`${node}-${nic.group}-${nic.position}`}
                className="border-b border-slate-100 align-top last:border-0 dark:border-slate-800/60"
              >
                <td className="py-2 pr-3 font-mono" translate="no">
                  {nic.slot}
                </td>
                <td className="py-2 pr-3 whitespace-nowrap">
                  {t.common.num(NIC_SPEED_LABEL[nic.speed])}
                </td>
                <td className="py-2 pr-3 text-slate-600 dark:text-slate-400">
                  {usage(plan, nic.name, t)}
                </td>
                <td className="w-56 py-1">
                  {node ? (
                    <ValidatedInput
                      value={nic.nodeSpecific ? nic.name : ''}
                      parse={parserFor(nic)}
                      onCommit={(name) => setNodeNicName(node, nic.group, nic.position, name)}
                      placeholder={nic.defaultName}
                      ariaLabel={s.nameOnNodeAria(nic.slot, nodes[node - 1]!.hostname)}
                      mono
                    />
                  ) : (
                    <ValidatedInput
                      value={nic.custom ? nic.name : ''}
                      parse={parserFor(nic)}
                      onCommit={(name) => setNicName(nic.group, nic.position, name)}
                      placeholder={nic.slot}
                      ariaLabel={s.nameAria(nic.slot, t.common.num(NIC_SPEED_LABEL[nic.speed]))}
                      mono
                    />
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <details
        open={expert || undefined}
        className="group bg-white dark:bg-slate-900 rounded-lg border border-slate-200 dark:border-slate-800"
      >
        <summary className="flex cursor-pointer list-none items-center gap-2 px-3 py-2.5 text-sm font-medium">
          <ChevronRight className="h-4 w-4 transition-transform group-open:rotate-90" aria-hidden />
          {s.identifyTitle}
        </summary>
        <div className="px-3 pb-3">
          <p className="text-xs text-slate-600 dark:text-slate-400">{s.identifyIntro}</p>
          <Commands text={s.identifyCommands} />
        </div>
      </details>
    </div>
  );
}
