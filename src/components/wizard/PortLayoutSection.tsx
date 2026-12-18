import { useMemo } from 'react';
import { useT } from '../../i18n/index.ts';
import { NIC_SPEED_LABEL } from '../../model/derive.ts';
import { hasCeph, onEthernet, planStorages } from '../../model/extraStorage.ts';
import {
  movePort,
  portTarget,
  setBondMode,
  toggleRole,
  type PortTarget,
} from '../../model/portLayout.ts';
import { PORT_ROLES, type PortLink, type PortRole } from '../../model/schema.ts';
import { portLayoutFromPlan, type Link } from '../../engine/networkGenerator.ts';
import { useNetworkPlan } from '../../engine/useNetworkPlan.ts';
import { useProject } from '../../store/projectStore.ts';
import { Segmented } from '../ui/Segmented.tsx';

const chip = (active: boolean, disabled = false) =>
  `rounded-sm border px-2.5 py-0.5 text-xs ${
    active
      ? 'border-accent-500 bg-accent-500/15 font-medium text-slate-900 dark:text-white'
      : 'border-slate-300 text-slate-600 dark:border-slate-700 dark:text-slate-400'
  } ${disabled ? '' : 'hover:border-accent-500'}`;

/**
 * Which port carries which traffic: the planner's choice, or the user's own links. Ports on
 * the same link become a bond. Part of the ports section, under the port rows: the links
 * these ports make are always shown; Manual adds a link choice per port.
 */
export function PortLayoutSection() {
  const config = useProject((s) => s.config);
  const setPortLayout = useProject((s) => s.setPortLayout);
  const plan = useNetworkPlan();
  const t = useT();
  const s = t.wizard.portLayout;
  const purposeLabel = t.output.network.purpose;
  const d = plan.derived;
  const layout = config.network.portLayout;
  const manual = layout !== undefined;

  // The links shown as cards: the user's, or the planner's when automatic.
  const cards: PortLink[] = useMemo(() => layout ?? portLayoutFromPlan(plan), [layout, plan]);
  const linkOf = (link: PortLink): Link | undefined =>
    plan.links.find((l) => l.members.some((m) => link.ports.includes(m.ref)));
  // What a link really carries, e.g. “Management, Corosync link 0, VM traffic”.
  const carried = (link: Link | undefined) =>
    link
      ? [
          ...new Set(
            plan.assignments
              .filter((a) => a.link === link.name)
              .map((a) => t.common.labels.trafficRole[a.role]),
          ),
        ]
      : [];
  const nicByRef = new Map(plan.nics.map((n) => [n.ref, n]));

  const roles = PORT_ROLES.filter((r) =>
    r === 'cephCluster'
      ? hasCeph(config)
      : r === 'corosync'
        ? d.isCluster
        : r === 'storage'
          ? d.isCluster || planStorages(config).some(onEthernet)
          : true,
  );
  const update = (next: PortLink[]) => setPortLayout(next);

  // Card number of each non-mesh link (1-based), used in the per-port select.
  const numbered = cards.flatMap((l, i) => (l.mesh ? [] : [i]));
  const linkName = (i: number) => {
    const link = linkOf(cards[i]!);
    return link?.name ?? cards[i]!.ports.map((r) => nicByRef.get(r)?.name ?? r).join('+');
  };

  return (
    <div
      data-field="network.portLayout"
      className="flex flex-col gap-3 border-t border-slate-200 pt-4 dark:border-slate-800"
    >
      <Segmented
        label={s.modeLabel}
        variant="cards"
        value={manual ? 'manual' : 'auto'}
        onChange={(mode) => setPortLayout(mode === 'manual' ? portLayoutFromPlan(plan) : undefined)}
        options={[
          {
            value: 'auto',
            label: s.auto,
            description: s.autoDesc,
            badge: t.storage.step.recommended,
          },
          { value: 'manual', label: s.manual, description: s.manualDesc },
        ]}
      />
      <p className="text-xs text-slate-600 dark:text-slate-400">{s.description}</p>

      {manual && (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[28rem] text-sm">
            <thead>
              <tr className="border-b border-slate-200 text-left text-xs text-slate-600 dark:border-slate-800 dark:text-slate-400">
                <th scope="col" className="py-1.5 pr-3 font-medium">
                  {s.colPort}
                </th>
                <th scope="col" className="py-1.5 pr-3 font-medium">
                  {s.colSpeed}
                </th>
                <th scope="col" className="py-1.5 font-medium">
                  {s.colLink}
                </th>
              </tr>
            </thead>
            <tbody>
              {plan.nics.map((nic) => {
                const target = portTarget(layout, nic.ref);
                return (
                  <tr
                    key={nic.ref}
                    className="border-b border-slate-100 last:border-0 dark:border-slate-800/60"
                  >
                    <td className="py-1.5 pr-3 font-mono" translate="no">
                      {nic.name}
                    </td>
                    <td className="py-1.5 pr-3 whitespace-nowrap">
                      {t.common.num(NIC_SPEED_LABEL[nic.speed])}
                    </td>
                    <td className="py-1">
                      <select
                        aria-label={s.linkAria(nic.name)}
                        value={String(target)}
                        onChange={(e) => {
                          const v = e.target.value;
                          const next: PortTarget =
                            v === 'new' || v === 'mesh' || v === 'none' ? v : Number(v);
                          update(movePort(layout, nic.ref, next));
                        }}
                        className="w-full max-w-xs rounded-md border border-slate-300 bg-white px-2 py-1 text-sm dark:border-slate-700 dark:bg-slate-900"
                      >
                        {numbered.map((i, n) => (
                          <option key={i} value={i}>
                            {s.linkOption(n + 1, linkName(i))}
                          </option>
                        ))}
                        <option value="new">{s.newLink}</option>
                        {d.isFullMesh && <option value="mesh">{s.meshPort}</option>}
                        <option value="none">{s.notUsed}</option>
                      </select>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      <ul className="grid gap-3 sm:grid-cols-2">
        {cards.map((card, i) => {
          const link = linkOf(card);
          const ports = card.ports.map((r) => nicByRef.get(r)).filter((n) => n !== undefined);
          if (ports.length === 0) return null;
          const n = numbered.indexOf(i) + 1;
          const bond = !card.mesh && ports.length > 1;
          const bondMode =
            card.bondMode ?? (config.network.switch.lacp8023ad ? '802.3ad' : 'active-backup');
          return (
            <li
              key={card.ports.join()}
              className="rounded-lg border border-slate-200 p-3 dark:border-slate-800"
            >
              <p className="text-sm font-medium">
                {card.mesh ? s.meshTitle : s.linkTitle(n)}
                {link && !card.mesh && (
                  <span
                    className="ml-2 font-mono text-slate-600 dark:text-slate-400"
                    translate="no"
                  >
                    {link.name}
                  </span>
                )}
              </p>
              <p
                className="mt-0.5 font-mono text-xs text-slate-600 dark:text-slate-400"
                translate="no"
              >
                {ports
                  .map((p) => `${p.name} (${t.common.num(NIC_SPEED_LABEL[p.speed])})`)
                  .join(' + ')}
              </p>
              {!card.mesh && (
                <div className="mt-2">
                  {manual && (
                    <p className="text-xs text-slate-600 dark:text-slate-400">{s.traffic}</p>
                  )}
                  <div className="mt-1 flex flex-wrap gap-1.5">
                    {manual &&
                      roles.map((role: PortRole) => (
                        <button
                          key={role}
                          type="button"
                          aria-pressed={card.roles.includes(role)}
                          onClick={() => update(toggleRole(layout, i, role))}
                          className={chip(card.roles.includes(role))}
                        >
                          {purposeLabel[role]}
                        </button>
                      ))}
                  </div>
                  <p className="mt-1.5 text-xs text-slate-600 dark:text-slate-400">
                    {carried(link).length ? s.carries(carried(link).join(', ')) : s.noTraffic}
                  </p>
                </div>
              )}
              {bond && manual && (
                <div className="mt-3">
                  <Segmented
                    label={s.bondMode}
                    value={bondMode}
                    onChange={(mode) => update(setBondMode(layout, i, mode))}
                    options={[
                      { value: '802.3ad', label: s.lacp },
                      { value: 'active-backup', label: s.activeBackup },
                    ]}
                    hint={
                      bondMode === '802.3ad' && !config.network.switch.lacp8023ad
                        ? s.switchNoLacp
                        : undefined
                    }
                  />
                </div>
              )}
              {bond && !manual && link?.bondMode && (
                <p className="mt-2 text-xs text-slate-600 dark:text-slate-400">
                  {s.bondMode}: {link.bondMode === '802.3ad' ? s.lacp : s.activeBackup}
                </p>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
