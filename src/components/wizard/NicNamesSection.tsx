import { useMemo, useState } from 'react';
import type { ParseResult } from '../../lib/parsers.ts';
import { NIC_SPEED_LABEL } from '../../model/derive.ts';
import {
  nicNameConflict,
  namedNics,
  nodesWithOwnNicNames,
  type NamedNic,
} from '../../model/nicNames.ts';
import { IfaceNameSchema } from '../../model/schema.ts';
import { useNetworkPlan } from '../../engine/useNetworkPlan.ts';
import { planForNode, roleLabel, type NetworkPlan } from '../../engine/networkGenerator.ts';
import { allNodes } from '../../engine/networkRenderer.ts';
import { useProject } from '../../store/projectStore.ts';
import { FormSection } from '../ui/FormSection.tsx';
import { ValidatedInput } from '../ui/ValidatedInput.tsx';

/** What a NIC carries in the plan, e.g. “bond1 · Ceph public, Migration”. */
function usage(plan: NetworkPlan, nicName: string): string {
  if (plan.mesh?.ports.includes(nicName)) return 'Full-mesh port';
  const link = plan.links.find((l) => l.members.some((m) => m.name === nicName));
  if (!link) return 'unused';
  const roles = [
    ...new Set(plan.assignments.filter((a) => a.link === link.name).map((a) => roleLabel(a.role))),
  ];
  const what = roles.length ? roles.join(', ') : 'unused';
  return link.kind === 'bond' ? `${link.name} · ${what}` : what;
}

export function NicNamesSection() {
  const config = useProject((s) => s.config);
  const setNicName = useProject((s) => s.setNicName);
  const setNodeNicName = useProject((s) => s.setNodeNicName);
  const basePlan = useNetworkPlan();
  const nodes = useMemo(() => allNodes(config), [config]);
  // 0 = default names for all nodes; otherwise a 1-based node number.
  const [selected, setSelected] = useState(0);
  const node = selected > nodes.length ? 0 : selected;
  const nics = useMemo(() => namedNics(config, node || undefined), [config, node]);
  const plan = useMemo(
    () => (node ? planForNode(config, node, basePlan) : basePlan),
    [config, node, basePlan],
  );
  const customised = useMemo(() => new Set(nodesWithOwnNicNames(config)), [config]);
  const pve9 = config.meta.pveVersion === 9;

  const parserFor =
    (nic: NamedNic) =>
    (text: string): ParseResult<string> => {
      const t = text.trim();
      if (t === '') return { ok: true, value: '' };
      const r = IfaceNameSchema.safeParse(t);
      if (!r.success) return { ok: false, error: r.error.issues[0]?.message ?? 'Invalid name' };
      const conflict = nicNameConflict(t, nic, nics);
      return conflict ? { ok: false, error: conflict } : { ok: true, value: t };
    };

  const pill = (active: boolean) =>
    `rounded-md px-2.5 py-1 font-mono text-xs ${
      active
        ? 'bg-white font-semibold shadow-sm dark:bg-slate-800'
        : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
    }`;

  return (
    <FormSection
      field="network.nicNames"
      title="Interface names (optional)"
      description={
        pve9
          ? 'Leave empty to keep nic0 … nicN and pin them with pve-network-interface-pinning, or enter the names the nodes already use. They appear in every generated config.'
          : 'Enter the names the nodes use (see ip -br link), e.g. eno1 or enp65s0f0np0. Empty rows keep the placeholder nicN.'
      }
    >
      {nodes.length > 1 && (
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-sm text-slate-600 dark:text-slate-400">Names for:</span>
          <div className="inline-flex flex-wrap gap-1 rounded-lg border border-slate-200 bg-slate-100 p-1 dark:border-slate-800 dark:bg-slate-900">
            <button
              type="button"
              aria-pressed={node === 0}
              onClick={() => setSelected(0)}
              className={pill(node === 0).replace('font-mono ', '')}
            >
              All nodes
            </button>
            {nodes.map((n) => (
              <button
                key={n.index}
                type="button"
                aria-pressed={node === n.index}
                onClick={() => setSelected(n.index)}
                className={pill(node === n.index)}
              >
                {n.hostname}
                {customised.has(n.index) && (
                  <>
                    <span className="ml-1 text-accent-700 dark:text-accent-400" aria-hidden>
                      •
                    </span>
                    <span className="sr-only"> (own names)</span>
                  </>
                )}
              </button>
            ))}
          </div>
        </div>
      )}
      {node > 0 && (
        <p className="text-xs text-slate-600 dark:text-slate-400">
          Only names that differ on {nodes[node - 1]!.hostname} — e.g. after a NIC or mainboard
          change. Empty fields use the name for all nodes (shown greyed out).
        </p>
      )}

      <div className="overflow-x-auto">
        <table className="w-full min-w-[32rem] text-sm">
          <thead>
            <tr className="border-b border-slate-200 text-left text-xs text-slate-600 dark:border-slate-800 dark:text-slate-400">
              <th scope="col" className="py-1.5 pr-3 font-medium">
                NIC
              </th>
              <th scope="col" className="py-1.5 pr-3 font-medium">
                Speed
              </th>
              <th scope="col" className="py-1.5 pr-3 font-medium">
                Used for
              </th>
              <th scope="col" className="py-1.5 font-medium">
                {node ? `Name on ${nodes[node - 1]!.hostname}` : 'Name on the host'}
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
                <td className="py-2 pr-3 whitespace-nowrap">{NIC_SPEED_LABEL[nic.speed]}</td>
                <td className="py-2 pr-3 text-slate-600 dark:text-slate-400">
                  {usage(plan, nic.name)}
                </td>
                <td className="w-56 py-1">
                  {node ? (
                    <ValidatedInput
                      value={nic.nodeSpecific ? nic.name : ''}
                      parse={parserFor(nic)}
                      onCommit={(name) => setNodeNicName(node, nic.group, nic.position, name)}
                      placeholder={nic.defaultName}
                      ariaLabel={`Interface name for ${nic.slot} on ${nodes[node - 1]!.hostname}`}
                      mono
                    />
                  ) : (
                    <ValidatedInput
                      value={nic.custom ? nic.name : ''}
                      parse={parserFor(nic)}
                      onCommit={(name) => setNicName(nic.group, nic.position, name)}
                      placeholder={nic.slot}
                      ariaLabel={`Interface name for ${nic.slot} (${NIC_SPEED_LABEL[nic.speed]})`}
                      mono
                    />
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </FormSection>
  );
}
