import { Cable, Info } from 'lucide-react';
import { addressRange } from '../../engine/networkRenderer.ts';
import { describeLink, roleLabel } from '../../engine/networkGenerator.ts';
import { useNetworkPlan } from '../../engine/useNetworkPlan.ts';
import { NIC_SPEED_LABEL } from '../../model/derive.ts';
import { MESH_MODE_LABEL } from '../../model/labels.ts';
import { useProject } from '../../store/projectStore.ts';

const th = 'px-3 py-2 text-left text-xs font-medium text-slate-600 dark:text-slate-400';
const td = 'px-3 py-2 align-top';

const PURPOSE_LABEL: Record<string, string> = {
  frontend: 'VM bridge (vmbr0)',
  storage: 'Storage / migration',
  cephCluster: 'Ceph cluster network',
  management: 'Management',
  corosync: 'Corosync (dedicated)',
  unused: 'Unused',
};

/** Network & VLAN allocation matrix (PLAN.md §9). */
export function NetworkMatrix() {
  const config = useProject((s) => s.config);
  const plan = useNetworkPlan();
  const linkLabel = (name: string) => {
    if (name === 'mesh') return plan.mesh ? `Full mesh: ${plan.mesh.ports.join(' + ')}` : 'mesh';
    const l = plan.links.find((x) => x.name === name);
    return l ? describeLink(l) : name;
  };

  return (
    <div className="flex flex-col gap-6">
      <Section
        title="Traffic & VLAN allocation"
        description="Which interface carries each traffic type, identical on every node; addresses increment per node."
      >
        <table className="w-full min-w-[760px] text-sm">
          <thead className="border-b border-slate-200 dark:border-slate-800">
            <tr>
              <th className={th}>Traffic</th>
              <th className={th}>Interface</th>
              <th className={th}>Physical carrier</th>
              <th className={th}>VLAN</th>
              <th className={th}>Subnet</th>
              <th className={th}>Node addresses</th>
              <th className={th}>MTU</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70">
            {plan.assignments.map((a) => (
              <tr key={a.role}>
                <td className={`${td} font-medium whitespace-nowrap`}>{roleLabel(a.role)}</td>
                <td translate="no" className={`${td} font-mono text-xs`}>
                  {a.iface}
                </td>
                <td className={`${td} text-xs`}>{linkLabel(a.link)}</td>
                <td translate="no" className={`${td} font-mono text-xs`}>
                  {a.vlan ?? 'untagged'}
                  {a.role === 'vm' && a.vlan !== null && (
                    <span className="block font-sans text-[11px] text-slate-600 dark:text-slate-400">
                      per guest NIC
                    </span>
                  )}
                </td>
                <td translate="no" className={`${td} font-mono text-xs`}>
                  {a.subnet}
                </td>
                <td translate="no" className={`${td} font-mono text-xs`}>
                  {a.hostAddressed ? addressRange(config, plan, a.role) : '—'}
                  {a.sharesAddressWith && (
                    <span className="block font-sans text-[11px] text-slate-600 dark:text-slate-400">
                      shares {roleLabel(a.sharesAddressWith)} address
                    </span>
                  )}
                </td>
                <td translate="no" className={`${td} font-mono text-xs`}>
                  {a.mtu}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </Section>

      <Section title="Physical ports (per node)">
        <table className="w-full min-w-[560px] text-sm">
          <thead className="border-b border-slate-200 dark:border-slate-800">
            <tr>
              <th className={th}>NIC</th>
              <th className={th}>Speed</th>
              <th className={th}>Member of</th>
              <th className={th}>Purpose</th>
              <th className={th}>MTU</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70">
            {plan.nics.map((nic) => {
              const link = plan.links.find((l) => l.members.some((m) => m.name === nic.name));
              const inMesh = plan.mesh?.ports.includes(nic.name);
              return (
                <tr key={nic.name}>
                  <td translate="no" className={`${td} font-mono text-xs`}>
                    {nic.name}
                  </td>
                  <td className={`${td} text-xs`}>{NIC_SPEED_LABEL[nic.speed]}</td>
                  <td translate="no" className={`${td} font-mono text-xs`}>
                    {inMesh
                      ? 'mesh'
                      : link?.kind === 'bond'
                        ? `${link.name} (${link.bondMode})`
                        : link?.bridge
                          ? link.bridge
                          : '—'}
                  </td>
                  <td className={`${td} text-xs`}>
                    {inMesh
                      ? 'Direct node-to-node link (see cabling)'
                      : link?.purposes.map((p) => PURPOSE_LABEL[p]).join(', ')}
                  </td>
                  <td translate="no" className={`${td} font-mono text-xs`}>
                    {inMesh ? plan.mesh!.mtu : (link?.mtu ?? 1500)}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </Section>

      {plan.mesh && (
        <Section
          title={`Mesh cabling — ${MESH_MODE_LABEL[plan.mesh.mode]}`}
          description="Connect these ports directly with DAC/fibre cables; no switch in between."
          icon={<Cable className="h-4 w-4" aria-hidden />}
        >
          <table className="w-full min-w-[420px] text-sm">
            <thead className="border-b border-slate-200 dark:border-slate-800">
              <tr>
                <th className={th}>Cable</th>
                <th className={th}>From</th>
                <th className={th}>To</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70">
              {plan.mesh.cabling.map((c, i) => (
                <tr key={i}>
                  <td translate="no" className={`${td} font-mono text-xs`}>
                    #{i + 1}
                  </td>
                  <td translate="no" className={`${td} font-mono text-xs`}>
                    {config.network.addressing.nodeNamePrefix}
                    {c.a.node}:{c.a.port}
                  </td>
                  <td translate="no" className={`${td} font-mono text-xs`}>
                    {config.network.addressing.nodeNamePrefix}
                    {c.b.node}:{c.b.port}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </Section>
      )}

      {plan.notes.length > 0 && (
        <Section title="Notes on this layout" icon={<Info className="h-4 w-4" aria-hidden />}>
          <ul className="list-disc space-y-1.5 px-8 py-3 text-sm text-slate-700 dark:text-slate-300">
            {plan.notes.map((n) => (
              <li key={n}>{n}</li>
            ))}
          </ul>
        </Section>
      )}
    </div>
  );
}

function Section({
  title,
  description,
  icon,
  children,
}: {
  title: string;
  description?: string;
  icon?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <section className="overflow-hidden rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900/60">
      <header className="border-b border-slate-200 px-4 py-3 dark:border-slate-800">
        <h2 className="flex items-center gap-2 text-sm font-semibold">
          {icon}
          {title}
        </h2>
        {description && (
          <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-400">{description}</p>
        )}
      </header>
      <div className="overflow-x-auto">{children}</div>
    </section>
  );
}
