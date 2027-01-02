// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { useShown } from '../../store/asItRuns.ts';
import { hostName } from '../../model/naming.ts';
import { Cable, Info } from 'lucide-react';
import { addressList, networkName } from '../../engine/addressPlan.ts';
import { addressRange } from '../../engine/networkRenderer.ts';
import { numberOf } from '../../engine/plainVlans.ts';
import { vlanLabel } from '../../engine/networkGenerator.ts';
import { groupTitle, netPorts, portGroups, trafficPorts } from '../../engine/perServer.ts';
import { notesOf } from '../../engine/planNotes.ts';
import { useNetworkPlan } from '../../engine/useNetworkPlan.ts';
import { NIC_SPEED_LABEL } from '../../model/derive.ts';
import { useLocale, useT } from '../../i18n/index.ts';

const th = 'px-3 py-2 text-left text-xs font-medium text-slate-600 dark:text-slate-400';
const td = 'px-3 py-2 align-top';

/** Network & VLAN allocation matrix (PLAN.md §9). */
export function NetworkMatrix() {
  const locale = useLocale();
  const { config } = useShown();
  const plan = useNetworkPlan();
  const t = useT();
  const roleLabel = (role: keyof typeof t.common.labels.trafficRole) =>
    t.common.labels.trafficRole[role];
  const notes = notesOf(config, plan, locale);

  return (
    <div className="flex flex-col gap-6">
      <Section
        title={t.output.network.trafficTitle}
        description={t.output.network.trafficDescription}
      >
        <table className="w-full min-w-[760px] text-sm">
          <thead className="border-b border-slate-200 dark:border-slate-800">
            <tr>
              <th className={th}>{t.output.network.colTraffic}</th>
              <th className={th}>{t.output.network.colInterface}</th>
              <th className={th}>{t.output.network.colCarrier}</th>
              <th className={th}>{t.output.network.colVlan}</th>
              <th className={th}>{t.output.network.colSubnet}</th>
              <th className={th}>{t.output.network.colAddresses}</th>
              <th className={th}>{t.output.network.colMtu}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70">
            {trafficPorts(config, plan, locale, t.output.network.fullMesh).map(
              ({ a, iface, carrier }) => (
                <tr key={a.vnet ?? a.role}>
                  <td className={`${td} font-medium whitespace-nowrap`}>{roleLabel(a.role)}</td>
                  <td translate="no" className={`${td} font-mono text-xs`}>
                    {iface}
                  </td>
                  <td className={`${td} text-xs`}>{carrier}</td>
                  <td translate="no" className={`${td} font-mono text-xs`}>
                    {vlanLabel(a, t.output.network.untagged, numberOf(config, a))}
                    {a.role === 'vm' && a.vlan !== null && !a.vnet && (
                      <span className="block font-sans text-xs text-slate-600 dark:text-slate-400">
                        {t.output.network.perGuestNic}
                      </span>
                    )}
                  </td>
                  <td translate="no" className={`${td} font-mono text-xs`}>
                    {a.subnet || '—'}
                  </td>
                  <td translate="no" className={`${td} font-mono text-xs`}>
                    {a.hostAddressed ? addressRange(config, plan, a.role) : '—'}
                    {a.sharesAddressWith && (
                      <span className="block font-sans text-xs text-slate-600 dark:text-slate-400">
                        {t.output.network.sharesAddress(roleLabel(a.sharesAddressWith))}
                      </span>
                    )}
                  </td>
                  <td translate="no" className={`${td} font-mono text-xs`}>
                    {a.mtu}
                  </td>
                </tr>
              ),
            )}
            {netPorts(config, plan, locale).map((n) => (
              <tr key={n.id}>
                <td className={`${td} font-medium`}>{n.name}</td>
                {[n.iface, n.carrier, n.vlan, n.subnet, n.addresses, n.mtu].map((x, i) => (
                  <td
                    key={i}
                    translate="no"
                    className={`${td} text-xs ${i === 1 ? '' : 'font-mono'}`}
                  >
                    {x}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </Section>

      <Section
        title={t.output.network.addressesTitle}
        description={t.output.network.addressesDescription}
      >
        <table className="w-full min-w-[640px] text-sm">
          <thead className="border-b border-slate-200 dark:border-slate-800">
            <tr>
              <th className={th}>{t.output.network.colAddress}</th>
              <th className={th}>{t.output.network.colDevice}</th>
              <th className={th}>{t.output.network.colPort}</th>
              <th className={th}>{t.output.network.colNetwork}</th>
              <th className={th}>{t.output.network.colVlan}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70">
            {addressList(config, plan, locale).map((r, i) => (
              <tr key={i}>
                <td translate="no" className={`${td} font-mono text-xs whitespace-nowrap`}>
                  {r.address}
                  {r.suggested && (
                    <span className="block font-sans text-xs text-slate-600 dark:text-slate-400">
                      {t.output.network.suggested}
                    </span>
                  )}
                </td>
                <td className={`${td} text-xs`}>{r.device}</td>
                <td className={`${td} text-xs`}>{r.port || '—'}</td>
                <td className={`${td} text-xs`}>{networkName(r, locale)}</td>
                <td translate="no" className={`${td} font-mono text-xs`}>
                  {r.vlan ?? '—'}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </Section>

      {portGroups(config, plan).map((g) => (
        <Section key={g.node} title={groupTitle(t.output.network.portsTitle, g)}>
          <table className="w-full min-w-[560px] text-sm">
            <thead className="border-b border-slate-200 dark:border-slate-800">
              <tr>
                <th className={th}>{t.output.network.colNic}</th>
                <th className={th}>{t.output.network.colSpeed}</th>
                <th className={th}>{t.output.network.colMemberOf}</th>
                <th className={th}>{t.output.network.colPurpose}</th>
                <th className={th}>{t.output.network.colMtu}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70">
              {g.plan.nics.map((nic) => {
                const link = g.plan.links.find((l) => l.members.some((m) => m.name === nic.name));
                const inMesh = g.plan.mesh?.ports.includes(nic.name);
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
                        ? t.output.network.meshLink
                        : link?.purposes.map((p) => t.output.network.purpose[p]).join(', ')}
                    </td>
                    <td translate="no" className={`${td} font-mono text-xs`}>
                      {inMesh ? g.plan.mesh!.mtu : (link?.mtu ?? 1500)}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </Section>
      ))}

      {plan.mesh && (
        <Section
          title={t.output.network.cablingTitle(t.common.labels.meshMode[plan.mesh.mode])}
          description={t.output.network.cablingDescription}
          icon={<Cable className="h-4 w-4" aria-hidden />}
        >
          <table className="w-full min-w-[420px] text-sm">
            <thead className="border-b border-slate-200 dark:border-slate-800">
              <tr>
                <th className={th}>{t.output.network.colCable}</th>
                <th className={th}>{t.output.network.colFrom}</th>
                <th className={th}>{t.output.network.colTo}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70">
              {plan.mesh.cabling.map((c, i) => (
                <tr key={i}>
                  <td translate="no" className={`${td} font-mono text-xs`}>
                    #{i + 1}
                  </td>
                  <td translate="no" className={`${td} font-mono text-xs`}>
                    {hostName(config, c.a.node)}:{c.a.port}
                  </td>
                  <td translate="no" className={`${td} font-mono text-xs`}>
                    {hostName(config, c.b.node)}:{c.b.port}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </Section>
      )}

      {notes.length > 0 && (
        <Section
          title={t.output.network.notesTitle}
          icon={<Info className="h-4 w-4" aria-hidden />}
        >
          <ul className="list-disc space-y-1.5 px-8 py-3 text-sm text-slate-700 dark:text-slate-300">
            {notes.map((n) => (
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
    <section className="overflow-hidden rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
      <header className="border-b border-slate-200 px-4 py-3 dark:border-slate-800">
        <h2 className="flex items-center gap-2 text-sm font-semibold">
          {icon}
          {title}
        </h2>
        {description && (
          <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-400">{description}</p>
        )}
      </header>
      {/* Wide tables scroll sideways, so keyboard users must be able to reach them. */}
      <div
        tabIndex={0}
        role="region"
        aria-label={title}
        className="overflow-x-auto focus-visible:outline-2 focus-visible:outline-accent-500"
      >
        {children}
      </div>
    </section>
  );
}
