import { Term } from '../ui/Term.tsx';
import { Trash2, TriangleAlert } from 'lucide-react';
import { useMemo, useState, type ReactNode } from 'react';
import {
  freeVlan,
  networkRows,
  sharedWith,
  sharePartners,
  type NetworkRow,
} from '../../engine/networks.ts';
import { mainBridge } from '../../engine/mainBridge.ts';
import type { NetworkPlan } from '../../engine/networkGenerator.ts';
import { ROLE_OF } from '../../engine/portPlan.ts';
import { serverInterfaces } from '../../engine/serverInterfaces.ts';
import { onCables } from '../../engine/serverNets.ts';
import { useNetworkPlan } from '../../engine/useNetworkPlan.ts';
import { useT } from '../../i18n/index.ts';
import { networkCidr } from '../../lib/ipv4.ts';
import { formatVlanId, parseVlanId, zodParser } from '../../lib/parsers.ts';
import { VlanSchema, type TrafficRole } from '../../model/schema.ts';
import { useProject } from '../../store/projectStore.ts';
import { Button } from '../ui/Button.tsx';
import { ServerMark } from '../ui/ServerMark.tsx';
import { ValidatedInput } from '../ui/ValidatedInput.tsx';
import { BridgeRows, MainBridge } from './BridgeRows.tsx';
import { NETWORK_COLS, NetworkLine } from './NetworkLine.tsx';
import { OobNetworkRow } from './OobNetworkRow.tsx';
import { RoutedBy } from './RoutedBy.tsx';
import { ServerNetRows } from './ServerNetRows.tsx';
import { InterfaceLine, SitsOn } from './SitsOn.tsx';
import { TableGroup } from './TableGroup.tsx';
import { VmNetworkRows } from './VmNetworkRows.tsx';

const parseSubnet = zodParser(VlanSchema.shape.subnet);

const muted = 'text-xs text-slate-600 dark:text-slate-400';
const link =
  'cursor-pointer text-left text-sm underline underline-offset-2 hover:text-accent-700 focus-visible:outline-2 focus-visible:outline-accent-500 dark:hover:text-accent-400';

/**
 * Every network there is, with its VLAN, its subnet and who routes it. On which port one runs is
 * said at the ports of the servers.
 */
export function NetworkTable() {
  const t = useT();
  const n = t.wizard.network;
  const x = t.wizard.ipPlan.table;
  const config = useProject((s) => s.config);
  const plan = useNetworkPlan();
  const rows = useMemo(() => networkRows(config, plan), [config, plan]);
  const { stack } = config.network;
  const onBridge = t.wizard.guestVlans.addHere(mainBridge(config));
  const servers = rows.filter((r) => r.role !== 'vm');
  const vms = rows.filter((r) => r.role === 'vm' && r.kind !== 'vnets');
  const ofVms = (
    <>
      {vms.map((r) => (
        <li key={r.role} data-network={r.role} className="py-2">
          <Row row={r} plan={plan} />
        </li>
      ))}
      <VmNetworkRows />
      {stack === 'sdn' && config.network.sdn.vnets.length === 0 && (
        <li className={`py-2 ${muted}`}>{t.wizard.sdn.noVnets}</li>
      )}
    </>
  );
  return (
    <div className="@container" data-field="network.vlanColors">
      <div
        aria-hidden
        className={`hidden gap-x-2.5 pb-2 text-xs font-medium text-slate-600 @min-[33rem]:grid dark:text-slate-400 ${NETWORK_COLS}`}
      >
        <span>{n.colTraffic}</span>
        <span>{stack === 'sdn' ? x.vlanOrTag : n.colVlanId}</span>
        <span>{n.colSubnet}</span>
        <span>{t.wizard.router.column}</span>
      </div>
      <TableGroup title={x.groups.servers} info={x.about.servers} field="network.serverNets">
        {servers.map((r) => (
          <li key={r.role} data-network={r.role} className="py-2">
            <Row row={r} plan={plan} />
          </li>
        ))}
        <ServerNetRows />
      </TableGroup>
      {stack === 'sdn' ? (
        <TableGroup
          title={x.groups.vnets}
          info={x.about.vnets}
          field="network.sdn"
          // Tunnels between the servers are on no bridge.
          on={config.network.sdn.zoneType === 'vlan' ? onBridge : undefined}
        >
          {ofVms}
        </TableGroup>
      ) : (
        <TableGroup
          title={x.groups.vms}
          info={x.about.vms}
          field="network.guestVlans"
          on={onBridge}
        >
          {ofVms}
        </TableGroup>
      )}
      <TableGroup title={x.groups.bridges} info={t.wizard.bridges.text} field="network.bridges">
        <MainBridge />
        <BridgeRows />
      </TableGroup>
      <TableGroup title={x.groups.oob}>
        <li data-network="oob" className="py-2">
          <OobNetworkRow />
        </li>
      </TableGroup>
    </div>
  );
}

function Row({ row, plan }: { row: NetworkRow; plan: NetworkPlan }) {
  const t = useT();
  const n = t.wizard.network;
  const x = t.wizard.ipPlan.table;
  const label = t.common.labels.trafficRole;
  const own = useProject((s) => s.ownNetwork);
  const { role } = row;
  /** A line without a network of its own. */
  const line = (children: ReactNode) => (
    <div className="grid items-center gap-x-2.5 gap-y-1 @min-[33rem]:grid-cols-[7.25rem_minmax(0,1fr)] @min-[42rem]:grid-cols-[11rem_minmax(0,1fr)]">
      <span className="text-sm">{label[role]}</span>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">{children}</div>
    </div>
  );
  switch (row.kind) {
    case 'own':
      return <OwnRow row={row} plan={plan} />;
    case 'vnets':
      // Each VNet has a line of its own.
      return null;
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
  row: { role, collision },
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
  // In the subnet of the servers it goes the way of that one.
  const inManagement =
    networkCidr(vlan.subnet) === networkCidr(config.network.addressing.vlans.management.subnet);
  const wayKey = role === 'management' || inManagement ? 'management' : role === 'vm' ? 'vm' : null;
  const reads = useProject((s) => s.servers);
  const iface = useMemo(() => serverInterfaces(config, plan, reads).get(role), [config, plan, reads, role]); // prettier-ignore
  const [open, setOpen] = useState(false);
  /** Cables between the servers are no bridge, bond or port one could choose here. */
  const movable = iface?.kind != null && ROLE_OF[role] !== undefined && !onCables(config, role);
  const partners = sharePartners(config, role, plan);
  const instead = collision && sharedWith(config, collision);
  return (
    <NetworkLine
      name={
        <>
          {role === 'corosync0' || role === 'corosync1' ? (
            <Term id="corosync">{label[role]}</Term>
          ) : (
            label[role]
          )}
          {iface && iface.names.length > 0 && (
            <InterfaceLine
              {...iface}
              label={label[role]}
              open={open}
              onOpen={movable ? () => setOpen(!open) : undefined}
            />
          )}
          {role === 'management' && (
            <span className="mt-1 block empty:hidden">
              <ServerMark field="network.addressing.vlans.management.subnet" />
            </span>
          )}
        </>
      }
      color={{ vlan: vlan.id, name: label[role] }}
      vlan={
        <ValidatedInput
          value={vlan.id}
          parse={parseVlanId}
          format={formatVlanId}
          onCommit={(id) => update(role, { id })}
          placeholder={n.untagged}
          ariaLabel={n.vlanIdAria(label[role])}
          mono
        />
      }
      subnet={
        <ValidatedInput
          value={vlan.subnet}
          parse={parseSubnet}
          onCommit={(subnet) => update(role, { subnet })}
          ariaLabel={n.subnetAria(label[role])}
          mono
        />
      }
      routed={<RoutedBy of={wayKey} name={label[role]} />}
      action={
        (partners.length > 0 || role === 'corosync1') && (
          <Button
            variant="ghost"
            className="px-1.5!"
            aria-label={x.remove(label[role])}
            title={x.remove(label[role])}
            icon={<Trash2 className="h-4 w-4" aria-hidden />}
            onClick={() => remove(role, partners[0] ?? null)}
          />
        )
      }
    >
      {open && movable && <SitsOn what={role} />}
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
    </NetworkLine>
  );
}
