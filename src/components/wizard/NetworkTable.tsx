import { Term } from '../ui/Term.tsx';
import { Trash2, TriangleAlert } from 'lucide-react';
import { useMemo, type ReactNode } from 'react';
import {
  freeVlan,
  networkRows,
  sharedWith,
  sharePartners,
  type NetworkRow,
} from '../../engine/networks.ts';
import type { NetworkPlan } from '../../engine/networkGenerator.ts';
import { portGroups, portsOfNetwork } from '../../engine/perServer.ts';
import { useNetworkPlan } from '../../engine/useNetworkPlan.ts';
import { useT } from '../../i18n/index.ts';
import { goToField } from '../../lib/focusField.ts';
import { formatVlanId, parseVlanId, zodParser } from '../../lib/parsers.ts';
import { NIC_SPEED_LABEL } from '../../model/derive.ts';
import { VlanSchema, type TrafficRole } from '../../model/schema.ts';
import { useProject } from '../../store/projectStore.ts';
import { Button } from '../ui/Button.tsx';
import { ServerMark } from '../ui/ServerMark.tsx';
import { ValidatedInput } from '../ui/ValidatedInput.tsx';

const parseSubnet = zodParser(VlanSchema.shape.subnet);

/** One line on a wide panel, the fields below the name on a narrow one. */
const COLS = '@lg:grid-cols-[8rem_6.75rem_minmax(0,1fr)_minmax(0,8.5rem)_2.25rem]';
const muted = 'text-xs text-slate-600 dark:text-slate-400';
const link =
  'cursor-pointer text-left text-sm underline underline-offset-2 hover:text-accent-700 focus-visible:outline-2 focus-visible:outline-accent-500 dark:hover:text-accent-400';

/** The networks this design needs: VLAN, subnet, the port, and a way to do without one. */
export function NetworkTable() {
  const t = useT();
  const n = t.wizard.network;
  const x = t.wizard.ipPlan.table;
  const config = useProject((s) => s.config);
  const plan = useNetworkPlan();
  const rows = useMemo(() => networkRows(config, plan), [config, plan]);
  // Each server under the names it has; empty when none of them has a port to spare.
  const unused = useMemo(
    () =>
      portGroups(config, plan)
        .flatMap((g) => {
          const idle = g.plan.links
            .filter((l) => l.purposes.includes('unused'))
            .map((l) => `${l.name} · ${t.common.num(NIC_SPEED_LABEL[l.members[0]!.speed])}`)
            .join(', ');
          return idle ? [g.hosts ? `${idle} (${g.hosts})` : idle] : [];
        })
        .join('; '),
    [config, plan, t],
  );
  return (
    <div className="@container">
      <div
        aria-hidden
        className={`hidden gap-x-3 pb-2 text-xs font-medium text-slate-600 @lg:grid dark:text-slate-400 ${COLS}`}
      >
        <span>{n.colTraffic}</span>
        <span>{n.colVlanId}</span>
        <span>{n.colSubnet}</span>
        <span>{x.runsOn}</span>
      </div>
      <ul className="divide-y divide-slate-200 dark:divide-slate-800">
        {rows.map((r) => (
          <li key={r.role} data-network={r.role} className="py-2">
            <Row row={r} plan={plan} />
          </li>
        ))}
      </ul>
      {unused && <p className={`mt-2 ${muted}`}>{x.unused(unused)}</p>}
    </div>
  );
}

/** `bond0 · 2 × 10 GbE`. */
function usePortText(plan: NetworkPlan) {
  const t = useT();
  return (name: string | null): string => {
    if (name === null) return t.wizard.ipPlan.table.noPort;
    if (name === 'mesh') return t.wizard.ipPlan.table.mesh;
    const l = plan.links.find((x) => x.name === name);
    if (!l) return name;
    const speed = t.common.num(NIC_SPEED_LABEL[l.members[0]!.speed]);
    return `${l.name} · ${l.members.length > 1 ? `${l.members.length} × ` : ''}${speed}`;
  };
}

/** The port of a network; where the servers call theirs differently, its bridge or each name. */
function PortNames({
  role,
  port,
  plan,
}: {
  role: TrafficRole;
  port: string | null;
  plan: NetworkPlan;
}) {
  const t = useT();
  const config = useProject((s) => s.config);
  const portText = usePortText(plan);
  const there = useMemo(() => portsOfNetwork(config, plan, role), [config, plan, role]);
  if (there.length < 2)
    return (
      <span translate="no" className="font-mono">
        {portText(port)}
      </span>
    );
  const name = (x: (typeof there)[number]) =>
    x.name === null || x.name === 'mesh' ? portText(x.name) : x.name;
  const bridges = new Set(there.map((x) => x.link?.bridge ?? null));
  const [bridge] = bridges;
  if (bridges.size === 1 && bridge) {
    const speeds = there.map((x) => t.common.num(NIC_SPEED_LABEL[x.link!.members[0]!.speed]));
    return (
      <span
        translate="no"
        className="font-mono"
        title={there.map((x) => `${x.hosts}: ${name(x)}`).join('\n')}
      >
        {bridge} · {[...new Set(speeds)].join(' / ')}
      </span>
    );
  }
  return there.map((x) => (
    <span key={x.hosts} translate="no" className="block font-mono break-words">
      {x.hosts}: {name(x)}
    </span>
  ));
}

function Row({ row, plan }: { row: NetworkRow; plan: NetworkPlan }) {
  const t = useT();
  const n = t.wizard.network;
  const x = t.wizard.ipPlan.table;
  const label = t.common.labels.trafficRole;
  const { sdn } = useProject((s) => s.config.network);
  const own = useProject((s) => s.ownNetwork);
  const { role } = row;
  /** A line without a network of its own. */
  const line = (children: ReactNode) => (
    <div className="grid items-center gap-x-3 gap-y-1 @lg:grid-cols-[8rem_minmax(0,1fr)]">
      <span className="text-sm">{label[role]}</span>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">{children}</div>
    </div>
  );
  switch (row.kind) {
    case 'own':
      return <OwnRow row={row} plan={plan} />;
    case 'vnets':
      return line(
        <>
          {sdn.zoneType === 'vlan' && sdn.vnets.length > 0 && (
            <span translate="no" className="font-mono">
              VLAN {sdn.vnets.map((v) => v.tag).join(', ')}
            </span>
          )}
          <button
            type="button"
            className={link}
            onClick={() => goToField('network', 'network.sdn')}
          >
            {t.wizard.ipPlan.vnetsDefine}
          </button>
        </>,
      );
    case 'none':
      return line(
        <>
          {n.oneCorosync}
          <button type="button" className={link} onClick={() => own(role)}>
            {n.addCorosync}
          </button>
        </>,
      );
    case 'shared':
      return line(
        row.because === 'chosen' ? (
          <SharedRow role={role} owner={row.with} plan={plan} />
        ) : (
          <span className={muted}>{x.because[row.because](label[row.with])}</span>
        ),
      );
  }
}

/** Whose network the traffic uses, to change it or to give it one of its own. */
function SharedRow({
  role,
  owner,
  plan,
}: {
  role: TrafficRole;
  owner: TrafficRole;
  plan: NetworkPlan;
}) {
  const t = useT();
  const x = t.wizard.ipPlan.table;
  const label = t.common.labels.trafficRole;
  const config = useProject((s) => s.config);
  const own = useProject((s) => s.ownNetwork);
  const remove = useProject((s) => s.removeNetwork);
  const partners = sharePartners(config, role, plan);
  return (
    <>
      <span>{x.usesOf}</span>
      {partners.length > 1 || role === 'corosync1' ? (
        <select
          aria-label={x.usesAria(label[role])}
          value={owner}
          onChange={(e) =>
            remove(role, e.target.value === '' ? null : (e.target.value as TrafficRole))
          }
          className="rounded-md border border-slate-300 bg-white px-2 py-1 text-sm focus:border-accent-500 focus:ring-1 focus:ring-accent-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950"
        >
          {[...new Set([owner, ...partners])].map((p) => (
            <option key={p} value={p}>
              {label[p]}
            </option>
          ))}
          {role === 'corosync1' && <option value="">{x.noSecondLink}</option>}
        </select>
      ) : (
        <span className="font-medium">{label[owner]}</span>
      )}
      <button
        type="button"
        className={link}
        aria-label={`${x.own}: ${label[role]}`}
        onClick={() => own(role)}
      >
        {x.own}
      </button>
    </>
  );
}

function OwnRow({
  row: { role, link: port, wire, collision },
  plan,
}: {
  row: Extract<NetworkRow, { kind: 'own' }>;
  plan: NetworkPlan;
}) {
  const t = useT();
  const n = t.wizard.network;
  const x = t.wizard.ipPlan.table;
  const label = t.common.labels.trafficRole;
  const config = useProject((s) => s.config);
  const update = useProject((s) => s.updateVlan);
  const remove = useProject((s) => s.removeNetwork);
  const separate = useProject((s) => s.separateNetwork);
  const vlan = config.network.addressing.vlans[role];
  const partners = sharePartners(config, role, plan);
  const instead = collision && sharedWith(config, collision);
  const alone = plan.assignments.filter((a) => a.link === port && !a.sharesAddressWith).length < 2;
  const on =
    port === 'mesh' || port === null
      ? ''
      : wire === 'tagged'
        ? x.tagged
        : wire === 'port'
          ? x.port(vlan.id!)
          : alone
            ? x.ownPort
            : x.untagged;
  return (
    <div className="flex flex-col gap-2">
      <div
        className={`grid grid-cols-[6.75rem_minmax(0,1fr)_2.25rem] items-start gap-x-3 gap-y-1 ${COLS}`}
      >
        <div className="col-span-2 self-center text-sm @lg:col-span-1">
          {role === 'corosync0' || role === 'corosync1' ? (
            <Term id="corosync">{label[role]}</Term>
          ) : (
            label[role]
          )}
          {role === 'management' && (
            <span className="mt-1 block empty:hidden">
              <ServerMark field="network.addressing.vlans.management.subnet" />
            </span>
          )}
        </div>
        <div className="order-3 @lg:order-none">
          <ValidatedInput
            value={vlan.id}
            parse={parseVlanId}
            format={formatVlanId}
            onCommit={(id) => update(role, { id })}
            placeholder={n.untagged}
            ariaLabel={n.vlanIdAria(label[role])}
            mono
          />
        </div>
        <div className="order-4 col-span-2 @lg:order-none @lg:col-span-1">
          <ValidatedInput
            value={vlan.subnet}
            parse={parseSubnet}
            onCommit={(subnet) => update(role, { subnet })}
            ariaLabel={n.subnetAria(label[role])}
            mono
          />
        </div>
        <div className="order-5 col-span-3 self-center text-xs @lg:order-none @lg:col-span-1">
          <PortNames role={role} port={port} plan={plan} />
          {on && <span className={`block ${muted}`}>{on}</span>}
        </div>
        <div className="order-2 justify-self-end @lg:order-none">
          {(partners.length > 0 || role === 'corosync1') && (
            <Button
              variant="ghost"
              aria-label={x.remove(label[role])}
              title={x.remove(label[role])}
              icon={<Trash2 className="h-4 w-4" aria-hidden />}
              onClick={() => remove(role, partners[0] ?? null)}
            />
          )}
        </div>
      </div>
      {collision && (
        <div
          role="alert"
          className="flex flex-col gap-2 rounded-md border-l-4 border-red-500 bg-red-50 dark:bg-red-500/10 px-3 py-2 text-sm"
        >
          <p className="flex items-start gap-2">
            <TriangleAlert
              className="mt-0.5 h-4 w-4 shrink-0 text-red-600 dark:text-red-400"
              aria-hidden
            />
            {collision.vlan === null
              ? x.sameWire(label[collision.with])
              : x.sameVlan(label[collision.with], collision.vlan)}
          </p>
          <div className="flex flex-wrap gap-2 pl-6">
            <Button onClick={() => separate(role)}>
              {x.useVlan(freeVlan(config, role))}
              <span className="sr-only">: {label[role]}</span>
            </Button>
            <Button onClick={() => remove(role, instead)}>
              {instead ? x.share(label[instead]) : x.noSecondLink}
              <span className="sr-only">: {label[role]}</span>
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
