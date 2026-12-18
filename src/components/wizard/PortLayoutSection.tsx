import { Plus, TriangleAlert, X } from 'lucide-react';
import { useMemo } from 'react';
import { useT } from '../../i18n/index.ts';
import { NIC_SPEED_LABEL } from '../../model/derive.ts';
import { hasCeph, onEthernet, planStorages } from '../../model/extraStorage.ts';
import { movePort, portTarget, setBondMode, toggleRole } from '../../model/portLayout.ts';
import { PORT_ROLES, type PortLink, type PortRole, type TrafficRole } from '../../model/schema.ts';
import { portLayoutFromPlan, type Link, type PlanNic } from '../../engine/networkGenerator.ts';
import { useNetworkPlan } from '../../engine/useNetworkPlan.ts';
import { useProject } from '../../store/projectStore.ts';
import { MenuButton, type MenuItem } from '../ui/MenuButton.tsx';
import { OutcomeTags, Outcomes, type Outcome } from '../ui/Outcomes.tsx';
import { Segmented } from '../ui/Segmented.tsx';
import { PanelRow, SubPanel } from '../ui/SubPanel.tsx';

const chip = (active: boolean) =>
  `rounded-sm border px-2 py-0.5 text-xs whitespace-nowrap hover:border-accent-500 ${
    active
      ? 'border-accent-500 bg-accent-500/15 font-medium text-slate-900 dark:text-white'
      : 'border-slate-300 text-slate-600 dark:border-slate-700 dark:text-slate-400'
  }`;

/** The traffic a toggled role stands for; anything else on the link was put there by the plan. */
const EXPLAINS: Record<PortRole, TrafficRole[]> = {
  frontend: ['vm'],
  management: ['management'],
  storage: ['storage', 'cephPublic', 'migration'],
  cephCluster: ['cephCluster'],
  corosync: ['corosync0', 'corosync1'],
};

const muted = 'text-xs text-slate-600 dark:text-slate-400';

interface Row {
  card: PortLink;
  /** Index in the layout, for the edits. */
  i: number;
  link: Link | undefined;
  ports: PlanNic[];
  name: string;
}

/**
 * Which port carries which traffic: the planner's choice, or the user's own links. Ports on
 * the same link become a bond. Part of the ports section, under the port rows. Each link is
 * one row named by its interface (`bond0`, `nic1`): its ports, its bond mode and its traffic,
 * with the traffic the plan adds by itself marked "auto"; Manual edits all of it in place.
 */
export function PortLayoutSection({ outcomes }: { outcomes: Outcome[] }) {
  const config = useProject((s) => s.config);
  const setPortLayout = useProject((s) => s.setPortLayout);
  const plan = useNetworkPlan();
  const t = useT();
  const s = t.wizard.portLayout;
  const roleLabel = t.common.labels.trafficRole;
  const d = plan.derived;
  const layout = config.network.portLayout;
  const manual = layout !== undefined;

  // The links: the user's, or the planner's when automatic.
  const cards: PortLink[] = useMemo(() => layout ?? portLayoutFromPlan(plan), [layout, plan]);
  const nicByRef = new Map(plan.nics.map((n) => [n.ref, n]));
  const linkOf = (card: PortLink): Link | undefined =>
    plan.links.find((l) => l.members.some((m) => card.ports.includes(m.ref)));

  // Bonds first, then single ports, the full mesh last.
  const rank = (r: Row) => (r.card.mesh ? 2 : r.ports.length > 1 ? 0 : 1);
  const rows: Row[] = cards
    .flatMap((card, i) => {
      const ports = card.ports.map((r) => nicByRef.get(r)).filter((n) => n !== undefined);
      const link = linkOf(card);
      const name = card.mesh ? s.meshTitle : (link?.name ?? ports.map((p) => p.name).join('+'));
      return ports.length ? [{ card, i, link, ports, name }] : [];
    })
    .sort((a, b) => rank(a) - rank(b));
  const links = rows.filter((r) => !r.card.mesh);
  const bonds = links.filter((r) => r.ports.length > 1).length;
  const summary = s.summary(
    bonds,
    links.length - bonds,
    rows.some((r) => r.card.mesh),
  );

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

  /** What a link carries that no toggled role explains: the plan's own placement. */
  const autoRoles = (row: Row): TrafficRole[] => {
    if (!row.link) return [];
    const explained = new Set(row.card.roles.flatMap((r) => EXPLAINS[r]));
    return [
      ...new Set(
        plan.assignments
          .filter((a) => a.link === row.link!.name && !explained.has(a.role))
          .map((a) => a.role),
      ),
    ];
  };
  const carried = (row: Row) => [
    ...new Set(
      plan.assignments.filter((a) => a.link === row.link?.name).map((a) => roleLabel[a.role]),
    ),
  ];

  const speed = (p: PlanNic) => t.common.num(p.speed);
  const where = (ref: string) => {
    const at = portTarget(cards, ref);
    if (at === 'none') return s.unassigned;
    return rows.find((r) => r.i === (at === 'mesh' ? cards.findIndex((c) => c.mesh) : at))?.name;
  };
  /** Ports that can join a link, each with its speed, where it is now, and a mixed-speed flag. */
  const addable = (row: Row | null, onSelect: (ref: string) => void): MenuItem[] =>
    plan.nics
      .filter((n) => !row || !row.card.ports.includes(n.ref))
      .map((n) => ({
        key: n.ref,
        label: `${n.name} · ${speed(n)}`,
        sub: where(n.ref),
        warn:
          row && !row.card.mesh && row.ports.some((p) => p.gbps !== n.gbps)
            ? s.otherSpeed
            : undefined,
        onSelect: () => onSelect(n.ref),
      }));
  const unassigned = plan.nics.filter((n) => portTarget(cards, n.ref) === 'none');

  const portChip = (row: Row, p: PlanNic) => (
    <li
      key={p.ref}
      className="inline-flex items-center gap-1 rounded-sm border border-slate-300 bg-white py-0.5 pr-1 pl-2 font-mono text-xs tabular-nums dark:border-slate-700 dark:bg-slate-950"
      translate="no"
    >
      {p.name} · {speed(p)}
      {manual && (
        <button
          type="button"
          aria-label={s.removePortAria(p.name, row.name)}
          onClick={() => update(movePort(layout, p.ref, 'none'))}
          className="rounded-sm p-0.5 text-slate-500 hover:text-red-700 dark:hover:text-red-400"
        >
          <X className="h-3 w-3" aria-hidden />
        </button>
      )}
    </li>
  );

  const mixed = (row: Row) =>
    !row.card.mesh && new Set(row.ports.map((p) => p.gbps)).size > 1
      ? [...new Set(row.ports.map((p) => t.common.num(NIC_SPEED_LABEL[p.speed])))].join(' + ')
      : null;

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
      <div className="flex flex-wrap items-center gap-1.5">
        <span className="rounded-sm border border-slate-300 px-2 py-0.5 font-mono text-xs text-slate-700 tabular-nums dark:border-slate-700 dark:text-slate-300">
          {summary}
        </span>
        <Outcomes items={outcomes} />
      </div>
      <p className={muted}>{s.description}</p>

      {!manual ? (
        <SubPanel
          title={s.auto}
          meta={<OutcomeTags items={[{ tone: 'neutral', text: summary }]} />}
        >
          {rows.map((row) => (
            <PanelRow
              key={row.card.ports.join()}
              note={
                row.card.mesh
                  ? undefined
                  : carried(row).length
                    ? s.carries(carried(row).join(', '))
                    : s.noTraffic
              }
            >
              <div>
                <p className="font-mono text-sm font-semibold" translate="no">
                  {row.name}
                </p>
                <p className={`mt-0.5 font-mono tabular-nums ${muted}`} translate="no">
                  {row.ports.map((p) => `${p.name} · ${speed(p)}`).join(' + ')}
                </p>
              </div>
              {row.ports.length > 1 && row.link?.bondMode && (
                <p className={muted}>
                  {s.bondMode}: {row.link.bondMode === '802.3ad' ? s.lacp : s.activeBackup}
                </p>
              )}
            </PanelRow>
          ))}
        </SubPanel>
      ) : (
        <div className="rounded-sm border border-slate-200 dark:border-slate-800">
          <ul className="divide-y divide-slate-200 dark:divide-slate-800">
            {rows.map((row) => {
              const bond = !row.card.mesh && row.ports.length > 1;
              const bondMode =
                row.card.bondMode ??
                (config.network.switch.lacp8023ad ? '802.3ad' : 'active-backup');
              const speeds = mixed(row);
              const auto = autoRoles(row);
              return (
                <li key={row.card.ports.join()} className="@container px-4 py-3">
                  <div className="grid grid-cols-1 items-start gap-x-6 gap-y-3 @2xl:grid-cols-[minmax(0,1.2fr)_auto_minmax(0,1.6fr)]">
                    {/* Interface and ports */}
                    <div className="flex flex-col gap-1.5">
                      <p className="font-mono text-sm font-semibold" translate="no">
                        {row.name}
                      </p>
                      <ul
                        className="flex flex-wrap items-center gap-1.5"
                        aria-label={s.portsOf(row.name)}
                      >
                        {row.ports.map((p) => portChip(row, p))}
                        <li>
                          <MenuButton
                            icon={<Plus className="h-3 w-3" aria-hidden />}
                            label={s.addPort}
                            ariaLabel={s.addPortAria(row.name)}
                            empty={s.noPortsLeft}
                            items={addable(row, (ref) =>
                              update(movePort(layout, ref, row.card.mesh ? 'mesh' : row.i)),
                            )}
                          />
                        </li>
                      </ul>
                      {speeds && (
                        <p className="flex items-center gap-1 text-xs text-amber-800 dark:text-amber-300">
                          <TriangleAlert className="h-3.5 w-3.5 shrink-0" aria-hidden />
                          {s.mixed(speeds)}
                        </p>
                      )}
                    </div>

                    {/* Mode */}
                    <div className="flex flex-col gap-1">
                      {bond ? (
                        <Segmented
                          label={s.bondMode}
                          value={bondMode}
                          onChange={(mode) => update(setBondMode(layout, row.i, mode))}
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
                      ) : (
                        <p className={muted}>{row.card.mesh ? s.meshMode : s.singlePort}</p>
                      )}
                    </div>

                    {/* Traffic */}
                    {!row.card.mesh && (
                      <div className="flex flex-col gap-1">
                        <p className={muted}>{s.traffic}</p>
                        <div className="flex flex-wrap gap-1.5">
                          {roles.map((role) => (
                            <button
                              key={role}
                              type="button"
                              aria-pressed={row.card.roles.includes(role)}
                              onClick={() => update(toggleRole(layout, row.i, role))}
                              className={chip(row.card.roles.includes(role))}
                            >
                              {s.roleShort[role]}
                            </button>
                          ))}
                          {auto.map((role) => (
                            <span
                              key={role}
                              title={s.autoHint}
                              className="rounded-sm border border-dashed border-slate-300 px-2 py-0.5 text-xs whitespace-nowrap text-slate-600 dark:border-slate-700 dark:text-slate-400"
                            >
                              {s.autoTag(roleLabel[role])}
                            </span>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
          <div className="flex flex-wrap items-center gap-2 border-t border-slate-200 bg-slate-50 px-4 py-2.5 dark:border-slate-800 dark:bg-slate-900">
            {unassigned.length > 0 && (
              <>
                <span className={muted}>{s.unassignedLabel}</span>
                <ul className="flex flex-wrap gap-1.5">
                  {unassigned.map((p) => (
                    <li
                      key={p.ref}
                      className="rounded-sm border border-slate-300 px-2 py-0.5 font-mono text-xs text-slate-600 tabular-nums dark:border-slate-700 dark:text-slate-400"
                      translate="no"
                    >
                      {p.name} · {speed(p)}
                    </li>
                  ))}
                </ul>
              </>
            )}
            <span className="ml-auto flex flex-wrap gap-2">
              {d.isFullMesh && !cards.some((c) => c.mesh) && (
                <MenuButton
                  icon={<Plus className="h-3 w-3" aria-hidden />}
                  label={s.meshPort}
                  empty={s.noPortsLeft}
                  items={addable(null, (ref) => update(movePort(layout, ref, 'mesh')))}
                />
              )}
              <MenuButton
                icon={<Plus className="h-3 w-3" aria-hidden />}
                label={s.newLink}
                empty={s.noPortsLeft}
                items={addable(null, (ref) => update(movePort(layout, ref, 'new')))}
              />
            </span>
          </div>
        </div>
      )}
    </div>
  );
}
