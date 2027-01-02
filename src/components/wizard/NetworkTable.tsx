// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { TriangleAlert } from 'lucide-react';
import { useMemo } from 'react';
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
import { SDN_ZONE_LABEL, sdnProblems } from '../../engine/sdnGenerator.ts';
import { serverInterfaces } from '../../engine/serverInterfaces.ts';
import { onCables } from '../../engine/serverNets.ts';
import { useNetworkPlan } from '../../engine/useNetworkPlan.ts';
import { useT } from '../../i18n/index.ts';
import { addressesIn } from '../../engine/networkUse.ts';
import { roleIp } from '../../engine/networkRenderer.ts';
import { networkCidr } from '../../lib/ipv4.ts';
import { formatVlanId, parseVlanId, zodParser } from '../../lib/parsers.ts';
import { VlanSchema, type TrafficRole } from '../../model/schema.ts';
import { useProject } from '../../store/projectStore.ts';
import { Button } from '../ui/Button.tsx';
import { Field, inputClass } from '../ui/Field.tsx';
import { Callout } from './Callout.tsx';
import { BridgeRows, MainBridge } from './BridgeRows.tsx';
import { NETWORK_COLS, NetworkLine } from './NetworkLine.tsx';
import { OobNetworkRow } from './OobNetworkRow.tsx';
import { RemoveNetwork, RoutedField, RowNote, VlanField } from './NetworkFields.tsx';
import { SubnetField } from './SubnetField.tsx';
import { ServerNetRows } from './ServerNetRows.tsx';
import { SitsOn } from './SitsOn.tsx';
import { TaggedField } from './TaggedField.tsx';
import { taggedBy } from '../../engine/plainVlans.ts';
import { TableGroup } from './TableGroup.tsx';
import { wasEdited } from '../../store/askForVms.ts';
import { VmStack } from './VmStack.tsx';
import { VmNetworkRows } from './VmNetworkRows.tsx';

const parseSubnet = zodParser(VlanSchema.shape.subnet);

const link =
  'cursor-pointer text-left underline underline-offset-2 hover:text-accent-700 focus-visible:outline-2 focus-visible:outline-accent-500 dark:hover:text-accent-400';

/**
 * Every network there is, one line each: what it is on the servers, its VLAN, its subnet and who
 * routes it. A click opens what can be changed.
 */
export function NetworkTable() {
  const t = useT();
  const n = t.wizard.network;
  const x = t.wizard.ipPlan.table;
  const config = useProject((s) => s.config);
  const plan = useNetworkPlan();
  const rows = useMemo(() => networkRows(config, plan), [config, plan]);
  const problems = useMemo(
    () => (config.network.stack === 'sdn' ? sdnProblems(config, plan).filter((p) => !p.vnet) : []),
    [config, plan],
  );
  const { stack, sdn } = config.network;
  const isSdn = stack === 'sdn';
  const servers = rows.filter((r) => r.role !== 'vm');
  const vms = rows.filter((r) => r.role === 'vm' && r.kind !== 'vnets');
  return (
    <div className="@container" data-field="network.vlanColors">
      <div
        aria-hidden
        className={`hidden gap-x-2.5 px-1 pb-2 text-xs font-medium text-slate-600 @min-[32rem]:grid dark:text-slate-400 ${NETWORK_COLS}`}
      >
        <span className="pl-3.5">{n.colTraffic}</span>
        <span>{x.onServers}</span>
        <span>{isSdn ? x.vlanOrTag : n.colVlanId}</span>
        <span>{n.colSubnet}</span>
        <span className="hidden @min-[37rem]:block">{t.wizard.router.column}</span>
      </div>
      <TableGroup title={x.groups.servers} info={x.about.servers} field="network.serverNets">
        {servers.map((r) => (
          <Row key={r.role} row={r} plan={plan} />
        ))}
        <ServerNetRows />
      </TableGroup>
      <TableGroup
        title={isSdn ? x.groups.vnets : x.groups.vms}
        info={isSdn ? x.about.vnets : x.about.vms}
        field={isSdn ? 'network.sdn' : 'network.guestVlans'}
        // Tunnels between the servers are on no bridge.
        on={
          isSdn && sdn.zoneType !== 'vlan'
            ? undefined
            : t.wizard.guestVlans.addHere(mainBridge(config))
        }
        settings={{
          now: isSdn ? x.stackSdn(SDN_ZONE_LABEL[sdn.zoneType]) : x.stackLinux,
          label: n.stackLabel,
          children: <VmStack />,
        }}
      >
        {problems.length > 0 && (
          <li className="py-2">
            <Callout>{problems.map((p) => t.rules.network.sdnProblem(p.text)).join('; ')}</Callout>
          </li>
        )}
        {vms.map((r) => (
          <Row key={r.role} row={r} plan={plan} />
        ))}
        <VmNetworkRows />
        {isSdn && sdn.vnets.length === 0 && (
          <li className="py-2 pl-4.5 text-xs text-slate-600 dark:text-slate-400">
            {t.wizard.sdn.noVnets}
          </li>
        )}
      </TableGroup>
      <TableGroup title={x.groups.bridges} info={t.wizard.bridges.text} field="network.bridges">
        <MainBridge />
        <BridgeRows />
      </TableGroup>
      <TableGroup title={x.groups.oob}>
        <OobNetworkRow />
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
  switch (row.kind) {
    case 'own':
      return <OwnRow row={row} plan={plan} />;
    case 'vnets':
      // Each VNet has a line of its own.
      return null;
    case 'none':
      return (
        <NetworkLine
          row={role}
          name={label[role]}
          note={
            <>
              {n.oneCorosync}{' '}
              <button type="button" className={link} onClick={() => own(role)}>
                {n.addCorosync}
              </button>
            </>
          }
        />
      );
    case 'shared':
      return row.because === 'chosen' || (row.because === 'noPort' && hasIdle(plan)) ? (
        <SharedRow role={role} owner={row.with} plan={plan} />
      ) : (
        <NetworkLine row={role} name={label[role]} note={x.because[row.because](label[row.with])} />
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
  const several = partners.length > 1 || role === 'corosync1';
  return (
    <NetworkLine row={role} name={label[role]} note={`${x.usesOf} ${label[owner]}`}>
      {several && (
        <Field label={x.usesLabel}>
          {(id) => (
            <select
              id={id}
              aria-label={x.usesAria(label[role])}
              value={owner}
              onChange={(e) =>
                remove(role, e.target.value === '' ? null : (e.target.value as TrafficRole))
              }
              className={inputClass}
            >
              {[...new Set([owner, ...partners])].map((p) => (
                <option key={p} value={p}>
                  {label[p]}
                </option>
              ))}
              {role === 'corosync1' && <option value="">{x.noSecondLink}</option>}
            </select>
          )}
        </Field>
      )}
      <Button
        className="w-fit self-end"
        aria-label={`${x.own}: ${label[role]}`}
        onClick={() => own(role)}
      >
        {x.own}
      </Button>
    </NetworkLine>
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
  const name = label[role];
  const config = useProject((s) => s.config);
  const update = useProject((s) => s.updateVlan);
  const remove = useProject((s) => s.removeNetwork);
  const separate = useProject((s) => s.separateNetwork);
  const vlan = config.network.addressing.vlans[role];
  const management = role === 'management';
  // In the subnet of the servers it goes the way of that one.
  const inManagement =
    networkCidr(vlan.subnet) === networkCidr(config.network.addressing.vlans.management.subnet);
  const wayKey = management || inManagement ? 'management' : role === 'vm' ? 'vm' : null;
  const reads = useProject((s) => s.servers);
  const runs = useProject((s) => s.change?.before ?? s.asRuns);
  const iface = useMemo(() => serverInterfaces(config, plan, reads, runs).get(role), [config, plan, reads, runs, role]); // prettier-ignore
  const range = role === 'vm' ? null : addressesIn(config, (node) => roleIp(plan, role, node));
  /** Cables between the servers are no bridge, bond or port one could choose here. */
  const movable = iface?.kind != null && ROLE_OF[role] !== undefined && !onCables(config, role);
  const tagged = useMemo(() => taggedBy(config, role), [config, role]);
  const partners = sharePartners(config, role, plan);
  const instead = collision && sharedWith(config, collision);
  return (
    <NetworkLine
      row={role}
      name={name}
      on={
        iface && {
          names: iface.text,
          kind: iface.kind ? x.kinds[iface.kind] : undefined,
        }
      }
      vlan={vlan.id === null ? n.untagged : tagged === 'switch' ? `${vlan.id} ${n.untagged}` : String(vlan.id)} // prettier-ignore
      wrap
      color={vlan.id}
      subnet={vlan.subnet}
      routed={wayKey}
      linked={management}
      alert={
        collision && (
          <div
            role="alert"
            className="flex flex-col gap-2 rounded-md border-l-4 border-red-500 bg-red-50 px-3 py-2 text-sm dark:bg-red-500/10"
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
                <span className="sr-only">: {name}</span>
              </Button>
              <Button onClick={() => remove(role, instead)}>
                {instead ? x.share(label[instead]) : x.noSecondLink}
                <span className="sr-only">: {name}</span>
              </Button>
            </div>
          </div>
        )
      }
    >
      <VlanField
        of={name}
        vlan={vlan.id}
        value={vlan.id}
        parse={parseVlanId}
        format={formatVlanId}
        onCommit={(id) => update(role, { id })}
        placeholder={n.untagged}
        hint={role === 'vm' ? undefined : n.tagBy.number}
        late
      />
      <TaggedField role={role} />
      <SubnetField
        of={name}
        field={management ? 'network.addressing.vlans.management.subnet' : undefined}
        value={vlan.subnet}
        parse={parseSubnet}
        onCommit={(subnet) => update(role, { subnet })}
      />
      {movable && <SitsOn what={role} />}
      {wayKey && (
        <RoutedField
          of={wayKey}
          name={name}
          field={
            management && config.network.router?.kind !== 'firewall' ? 'network.router' : undefined
          }
        />
      )}
      {range && <RowNote>{t.wizard.serverNets.addresses(range)}</RowNote>}
      {management && <RowNote>{x.stays}</RowNote>}
      {(partners.length > 0 || role === 'corosync1') && (
        <RemoveNetwork
          label={x.remove(name)}
          onRemove={() => wasEdited(() => remove(role, partners[0] ?? null))}
        />
      )}
    </NetworkLine>
  );
}

/** Fast ports that nothing uses: then a network has none of its own by choice, not for want of one. */
const hasIdle = (plan: NetworkPlan): boolean =>
  plan.links.some((l) => l.gbps >= 10 && l.purposes.includes('unused'));
