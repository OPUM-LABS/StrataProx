import { useMemo } from 'react';
import type { ParseResult } from '../../lib/parsers.ts';
import { NIC_SPEED_LABEL } from '../../model/derive.ts';
import { nicNameConflict, namedNics, type NamedNic } from '../../model/nicNames.ts';
import { IfaceNameSchema } from '../../model/schema.ts';
import { useNetworkPlan } from '../../engine/useNetworkPlan.ts';
import { roleLabel, type NetworkPlan } from '../../engine/networkGenerator.ts';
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
  const plan = useNetworkPlan();
  const nics = useMemo(() => namedNics(config), [config]);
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
                Name on the host
              </th>
            </tr>
          </thead>
          <tbody>
            {nics.map((nic) => (
              <tr
                key={`${nic.group}-${nic.position}`}
                className="border-b border-slate-100 align-top last:border-0 dark:border-slate-800/60"
              >
                <td className="py-2 pr-3 font-mono" translate="no">
                  {nic.slot}
                </td>
                <td className="py-2 pr-3 whitespace-nowrap">{NIC_SPEED_LABEL[nic.speed]}</td>
                <td className="py-2 pr-3 text-slate-600 dark:text-slate-400">
                  {usage(plan, nic.name)}
                </td>
                <td className="py-1 w-56">
                  <ValidatedInput
                    value={nic.custom ? nic.name : ''}
                    parse={parserFor(nic)}
                    onCommit={(name) => setNicName(nic.group, nic.position, name)}
                    placeholder={nic.slot}
                    ariaLabel={`Interface name for ${nic.slot} (${NIC_SPEED_LABEL[nic.speed]})`}
                    mono
                  />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </FormSection>
  );
}
