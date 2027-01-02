// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { inManagement, maintenanceNet } from '../model/maintenance.ts';
import { notThere } from './notThere.ts';
import { currentReads, type ServerFacts } from '../model/serverFacts.ts';
import { numberOf } from './plainVlans.ts';
import { twoStorageNetworks } from '../model/inactive.ts';
import { netAddress, planForNode } from './networkGenerator.ts';
import { upsRooms, withUps } from '../model/ups.ts';
import { deviceLabel } from './deviceList.ts';
import { usesPbs } from '../model/backupTargets.ts';
import { withName } from '../model/naming.ts';
import { MESSAGES } from '../i18n/messages.ts';
import type { Locale } from '../i18n/types.ts';
import { csvFile } from '../lib/csv.ts';
import type { WizardStep } from '../lib/routes.ts';
import { containsIp, intToIp, ipToInt, networkCidr, overlaps, parseCidr } from '../lib/ipv4.ts';
import { isMetro, usesHba } from '../model/derive.ts';
import { planStorages, type PlanStorage } from '../model/extraStorage.ts';
import { MAX_NODES, type ProjectConfig, type TrafficRole } from '../model/schema.ts';
import type { NetworkPlan, RoleAssignment } from './networkGenerator.ts';
import { allNodes, nodeIp, roleIp } from './networkRenderer.ts';
import { oobPlan, realPorts } from './oobPlan.ts';
import { ownDeviceName } from './switchItems.ts';

/**
 * The IP plan (v1.15): the devices outside the servers that need an address (witness, backup
 * server, NAS, SAN portals), a free address to suggest for each, every address of the plan
 * as one list, and what conflicts. Pure. A suggestion is never used in a command: only
 * addresses the user entered or accepted are.
 */

/** Where a device's address is stored. */
export type DeviceRef =
  | { kind: 'qdevice' }
  | { kind: 'pbs' }
  | { kind: 'offsite' }
  | { kind: 'pdm' }
  | { kind: 'veeam' }
  /** One of `network.devices`. */
  | { kind: 'own'; id: string }
  | { kind: 'ups'; room: 'a' | 'b'; index: number }
  /** A NAS or a SAN portal; `extra` = index in `storage.extra`, undefined for the main one. */
  | { kind: 'nas' | 'portal'; extra?: number; index: number };

export interface PlanDevice {
  key: string;
  ref: DeviceRef;
  label: string;
  /** Network it belongs in; null for a backup server at another site. */
  network: RoleAssignment | null;
  /** Of a device of one's own, whose address says the network: where none of the servers is. */
  place?: AddressPlace;
  /** '' = not decided yet. */
  address: string;
  /** A free address in its network, while none is entered. */
  suggestion: string | null;
}

/** Portals the commands of a SAN need: one per array and network for iSCSI, one per path for NVMe. */
export function portalCount(config: ProjectConfig, p: PlanStorage): number {
  if (p.kind !== 'shared-block' || usesHba(p.blockProtocol)) return 0;
  const arrays = p.main && isMetro(config.storage) ? 2 : 1;
  return arrays * (p.blockProtocol === 'iscsi' ? (twoStorageNetworks(config) && p.paths >= 2 ? 2 : 1) : p.paths); // prettier-ignore
}

/** The assignment whose subnet a role's traffic really uses. */
function networkOf(plan: NetworkPlan, role: TrafficRole): RoleAssignment | null {
  const a = plan.assignments.find((x) => x.role === role);
  const owner = a?.sharesAddressWith
    ? plan.assignments.find((x) => x.role === a.sharesAddressWith)
    : a;
  return owner?.hostAddressed ? owner : null;
}

const netLabel = (n: { name: string; vlan: number }): string => n.name || `VLAN ${n.vlan}`;
const netIp = (net: { subnet: string }, node: { hostId: number }): string | null =>
  netAddress(net, node)?.split('/')[0] ?? null;

/** Networks with an address of their own on the servers. */
export const ownNetworks = (plan: NetworkPlan) =>
  plan.assignments.filter((a) => a.hostAddressed && !a.sharesAddressWith);

/** Networks of VMs a firewall of its own routes, whose address in them nobody has entered. */
export const openGateways = (config: ProjectConfig) =>
  config.network.stack === 'sdn' &&
  !config.meta.running &&
  config.network.router?.kind === 'firewall'
    ? config.network.sdn.vnets.filter((v) => !v.gateway && v.subnet && config.network.sdn.zoneType === 'vlan' && (config.network.router?.routes?.[`vnet:${v.id}`] ?? 'router') === 'router') // prettier-ignore
    : [];

/** SDN networks with a gateway address, when SDN is used. */
const vnetGateways = (config: ProjectConfig) =>
  config.network.stack === 'sdn' ? config.network.sdn.vnets.filter((v) => v.gateway) : [];

/** The network an address is in, as the plan calls it. */
export type AddressPlace = Pick<AddressRow, 'network' | 'vlan' | 'subnet'>;
const OUTSIDE: AddressPlace = { network: 'outside', vlan: null, subnet: null };

/** The VLAN of the remote maintenance; null on a switch that carries nothing else. */
const maintenanceVlan = (c: ProjectConfig): number | null =>
  c.network.oob.placement === 'none' ? null : maintenanceNet(c).id;

/** Every network with a subnet, those of the VMs and of the remote maintenance included. */
export function addressNetworks(
  config: ProjectConfig,
  plan: NetworkPlan,
): (AddressPlace & { subnet: string })[] {
  const { stack, sdn, guestVlans, oob } = config.network;
  const vm = stack === 'linux' && !config.meta.running && plan.assignments.find((a) => a.role === 'vm'); // prettier-ignore
  const all = [
    ...ownNetworks(plan).map((a) => ({
      network: a.role,
      vlan: numberOf(config, a),
      subnet: a.subnet,
    })),
    ...plan.nets.map((n) => ({ network: { vnet: netLabel(n) }, vlan: n.vlan, subnet: n.subnet })),
    ...(vm ? [{ network: vm.role, vlan: vm.vlan, subnet: vm.subnet }] : []),
    ...(stack === 'sdn'
      ? sdn.vnets.map((v) => ({
          ...{ network: { vnet: v.alias || v.id }, subnet: v.subnet },
          vlan: sdn.zoneType === 'vlan' ? v.tag : null,
        }))
      : []),
    ...(guestVlans ?? []).map((v) => ({
      ...{ network: { vnet: v.name || `VLAN ${v.vlan}` }, vlan: v.vlan, subnet: v.subnet },
    })),
    ...(oob.placement === 'none' || inManagement(config) ? [] : [{ network: 'oob' as const, vlan: maintenanceVlan(config), subnet: oob.subnet }]), // prettier-ignore
  ];
  return all.flatMap((n) => (n.subnet ? [{ ...n, subnet: networkCidr(n.subnet) }] : []));
}

/** The network a device really is in: the one of its address, else the one it belongs in. */
export function placeOf(config: ProjectConfig, plan: NetworkPlan, d: PlanDevice): AddressPlace {
  const { network: n } = d;
  if (n && (!d.address || containsIp(n.subnet, d.address)))
    return { network: n.role, vlan: n.vlan, subnet: networkCidr(n.subnet) };
  if (!n) return d.place ?? { network: null, vlan: null, subnet: null };
  return addressNetworks(config, plan).find((x) => containsIp(x.subnet, d.address)) ?? OUTSIDE;
}

/**
 * The network of the servers a device really is in: with an address in another one than it belongs
 * in, its ports are in that one, whatever the plan would have liked.
 */
export function networkOfDevice(
  plan: NetworkPlan,
  d: PlanDevice,
  config?: ProjectConfig,
): RoleAssignment | null {
  if (!d.network || !d.address || containsIp(d.network.subnet, d.address)) return d.network;
  // A further network in which the servers have a leg of their own: a second NAS in its own VLAN.
  const own = config && serverNetOf(config, d.address);
  // The servers have it with frames of 1500 (networkRenderer.ts), so the other end does too.
  if (own) return { ...d.network, vlan: own.vlan, subnet: own.subnet, mtu: 1500 };
  // One that stands in a network of its own on purpose is in none of the plan.
  return ownNetworks(plan).find((a) => containsIp(a.subnet, d.address)) ?? null;
}

/** The network of the servers beside the usual ones that holds this address. */
export const serverNetOf = (config: ProjectConfig, address: string) =>
  (config.network.serverNets ?? []).find((n) => n.subnet !== '' && containsIp(n.subnet, address));

/** Where StrataProx itself is reached: in use, though no design says so. */
const own = new Set<string>();
export const noteOwnAddress = (url: string) => {
  const host = /^(?:https?:\/\/)?(\d{1,3}(?:\.\d{1,3}){3})(?::\d+)?\/?$/i.exec(url.trim())?.[1];
  if (host && !host.startsWith('127.')) own.add(host);
};

/** A free host address: from .5 up, leaving room for servers added later. */
function freeAddress(config: ProjectConfig, subnet: string, taken: Set<number>): string | null {
  const { network, size } = parseCidr(subnet);
  const first = config.network.addressing.firstHostId;
  const free = (id: number) => id < size - 1 && !taken.has(network + id) && !own.has(intToIp(network + id)); // prettier-ignore
  const forServers = (id: number) => id >= first && id < first + MAX_NODES;
  const last = Math.min(size - 2, 4096);
  for (let id = 5; id <= last; id++) if (!forServers(id) && free(id)) return intToIp(network + id);
  for (let id = 2; id <= last; id++) if (free(id)) return intToIp(network + id);
  return null;
}

/** Addresses something in the plan has. */
function takenBy(
  config: ProjectConfig,
  plan: NetworkPlan,
  devices: readonly PlanDevice[],
): Set<number> {
  const { gateway, dnsServer, timeServers = [] } = config.network.addressing;
  return new Set(
    [
      gateway,
      dnsServer,
      ...timeServers.filter((x) => /^[\d.]+$/.test(x)),
      ...vnetGateways(config).map((v) => v.gateway),
      ...allNodes(config).flatMap((n) => ownNetworks(plan).map((a) => roleIp(plan, a.role, n))),
      ...allNodes(config).flatMap((n) => plan.nets.map((x) => netIp(x, n))),
      ...oobPlan(config).ports.map((p) => p.address),
      ...devices.flatMap((d) => [d.address, d.suggestion]),
    ].flatMap((ip) => (ip ? [ipToInt(ip)] : [])),
  );
}

/** A free address in this network for one more device. */
export const freeAddressIn = (
  config: ProjectConfig,
  plan: NetworkPlan,
  subnet: string,
): string | null => freeAddress(config, subnet, takenBy(config, plan, planDevices(config, plan)));

export function planDevices(
  config: ProjectConfig,
  plan: NetworkPlan,
  locale: Locale = 'en',
): PlanDevice[] {
  const M = MESSAGES[locale].engine.network;
  const management = networkOf(plan, 'management');
  const out: PlanDevice[] = [];
  const add = (
    key: string,
    ref: DeviceRef,
    label: string,
    network: RoleAssignment | null,
    address: string,
  ) => out.push({ key, ref, label, network, address, suggestion: null });

  if (config.cluster.deployment === 'cluster' && config.cluster.qdevice === 'available')
    add(
      'qdevice',
      { kind: 'qdevice' },
      withName(config, M.ipPlan.qdevice, 'qdevice'),
      management,
      config.cluster.qdeviceAddress,
    );
  if (config.backup.solution.includes('pbs'))
    add(
      'pbs',
      { kind: 'pbs' },
      withName(config, M.oob.backupHost.pbs, 'pbs'),
      config.backup.pbsPlacement === 'remote' ? null : (networkOf(plan, 'backup') ?? management),
      config.backup.pbsAddress,
    );
  if (config.backup.solution.includes('veeam'))
    add(
      'veeam',
      { kind: 'veeam' },
      withName(config, M.oob.backupHost.veeam, 'veeam'),
      networkOf(plan, 'backup') ?? management,
      config.backup.veeamAddress ?? '',
    );
  const { offsiteCopy, offsiteAddress } = config.backup;
  // At another place: it is only here so its address stands with the others.
  if (usesPbs(config) && offsiteCopy && offsiteAddress)
    add('offsite', { kind: 'offsite' }, withName(config, M.oob.offsite, 'offsite'), null, offsiteAddress); // prettier-ignore
  if (config.manager)
    add(
      'pdm',
      { kind: 'pdm' },
      withName(config, deviceLabel(config, 'pdm', locale), 'pdm'),
      config.manager.place === 'elsewhere' ? null : management,
      config.manager.address,
    );
  // With USB it has none.
  if (config.power.connection === 'network')
    for (const { room, units } of upsRooms(config))
      units.forEach(({ name: key, address }, index) => {
        add(key, { kind: 'ups', room, index }, withName(config, deviceLabel(config, key, locale), key), management, address); // prettier-ignore
      });
  const maintenance = oobPlan(config).ports;
  for (const d of config.network.devices ?? []) {
    // A switch with this address in the network of the remote maintenance is listed there.
    if (d.address && maintenance.some((p) => p.id === d.device && p.address === d.address))
      continue;
    const network = d.address
      ? (ownNetworks(plan).find((a) => containsIp(a.subnet, d.address)) ?? null)
      : null;
    add(d.id, { kind: 'own', id: d.id }, ownDeviceName(config, d, locale), network, d.address);
    if (d.address && !network)
      out.at(-1)!.place =
        addressNetworks(config, plan).find((n) => containsIp(n.subnet, d.address)) ?? OUTSIDE;
  }
  const storage = networkOf(plan, 'storage') ?? management;
  const second = networkOf(plan, 'storage2');
  for (const p of planStorages(config)) {
    const key = p.main ? 'main' : `extra-${p.index}`;
    if (p.kind === 'shared-file')
      add(
        key,
        { kind: 'nas', extra: p.index, index: 0 },
        withName(config, M.oob.nas(p.id), `nas-${p.id}`),
        storage,
        p.addresses[0] ?? '',
      );
    const portals = portalCount(config, p);
    const perArray = p.main && isMetro(config.storage) ? portals / 2 : portals;
    for (let i = 0; i < portals; i++) {
      const array = perArray < portals ? (i < perArray ? 'A' : 'B') : '';
      add(
        `${key}-${i}`,
        { kind: 'portal', extra: p.index, index: i },
        M.ipPlan.portal(
          withName(config, M.oob.san(p.id, array), `san-${p.id}${array}`),
          perArray > 1 ? (i % perArray) + 1 : null,
        ),
        // By turns: the two paths of a SAN are in two networks.
        second && p.paths >= 2 && (i % perArray) % 2 === 1 ? second : storage,
        p.addresses[i] ?? '',
      );
    }
  }

  const taken = takenBy(config, plan, out);
  for (const d of out) {
    if (d.address || !d.network) continue;
    d.suggestion = freeAddress(config, d.network.subnet, taken);
    if (d.suggestion) taken.add(ipToInt(d.suggestion));
  }
  return out;
}

/** The config with addresses set for some devices. */
export function withDeviceAddresses(
  config: ProjectConfig,
  entries: readonly { ref: DeviceRef; address: string }[],
): ProjectConfig {
  const next = structuredClone(config);
  for (const { ref, address } of entries) {
    if (ref.kind === 'qdevice') next.cluster.qdeviceAddress = address;
    else if (ref.kind === 'pbs') next.backup.pbsAddress = address;
    else if (ref.kind === 'offsite') next.backup.offsiteAddress = address;
    else if (ref.kind === 'veeam') next.backup.veeamAddress = address;
    else if (ref.kind === 'pdm') {
      if (next.manager) next.manager.address = address;
    } else if (ref.kind === 'own') {
      const mine = next.network.devices?.find((d) => d.id === ref.id);
      if (mine) mine.address = address;
    } else if (ref.kind === 'ups')
      next.power = withUps(next, ref.room, ref.index, { address }).power;
    else {
      const list =
        ref.extra === undefined
          ? next.storage.sharedAddresses
          : next.storage.extra[ref.extra]!.addresses;
      while (list.length <= ref.index) list.push('');
      list[ref.index] = address;
    }
  }
  return next;
}

export interface AddressRow {
  address: string;
  device: string;
  /** Port or purpose on the device, e.g. `BMC`; '' when there is nothing to add. */
  port: string;
  /** Traffic role, `oob` or a network of VMs; null = another site, `outside` = in none of the plan. */
  network: TrafficRole | 'oob' | 'outside' | { vnet: string } | null;
  vlan: number | null;
  subnet: string | null;
  /** Only suggested: nobody has confirmed it. */
  suggested: boolean;
  /** A port for remote maintenance, whichever network it is in. */
  maintenance?: true;
}

/** Every address of the plan, by network: gateway, servers, devices, management ports. */
export function addressList(
  config: ProjectConfig,
  plan: NetworkPlan,
  locale: Locale = 'en',
): AddressRow[] {
  const t = MESSAGES[locale].engine.network.ipPlan;
  const { gateway } = config.network.addressing;
  const devices = planDevices(config, plan, locale);
  const rows: AddressRow[] = [];
  for (const a of ownNetworks(plan)) {
    const base = { network: a.role, vlan: numberOf(config, a), subnet: networkCidr(a.subnet) };
    const here: AddressRow[] = [];
    if (a.role === 'management')
      here.push({ ...base, address: gateway, device: t.gateway, port: '', suggested: false });
    for (const n of allNodes(config)) {
      const address = roleIp(plan, a.role, n);
      // As the port is called on this server.
      const port = planForNode(config, n.index, plan).assignments.find((x) => x.role === a.role)?.iface ?? a.iface; // prettier-ignore
      if (address) here.push({ ...base, address, device: n.hostname, port, suggested: false });
    }
    for (const d of devices) {
      const address = d.address || d.suggestion;
      if (address && d.network === a && (!d.address || containsIp(a.subnet, d.address)))
        here.push({ ...base, address, device: d.label, port: '', suggested: !d.address });
    }
    rows.push(...here.sort((x, y) => ipToInt(x.address) - ipToInt(y.address)));
  }
  for (const x of plan.nets)
    for (const n of allNodes(config)) {
      const address = netIp(x, n);
      const port = planForNode(config, n.index, plan).nets.find((y) => y.id === x.id)?.iface ?? x.iface; // prettier-ignore
      if (address)
        rows.push({
          ...{ address, device: n.hostname, port, network: { vnet: netLabel(x) }, vlan: x.vlan },
          ...{ subnet: networkCidr(x.subnet), suggested: false },
        });
    }
  for (const v of vnetGateways(config))
    rows.push({
      address: v.gateway,
      device: t.vnetGateway(v.alias || v.id),
      port: '',
      network: { vnet: v.id },
      vlan: config.network.sdn.zoneType === 'vlan' ? v.tag : null,
      subnet: v.subnet && networkCidr(v.subnet),
      suggested: false,
    });
  const oob = oobPlan(config, locale);
  rows.push(
    ...realPorts(config, locale)
      .flatMap((p): AddressRow[] =>
        p.address
          ? [
              {
                address: p.address,
                device: p.device,
                port: p.port,
                network: inManagement(config) ? 'management' : 'oob',
                vlan: maintenanceVlan(config),
                subnet: networkCidr(oob.subnet),
                suggested: false,
                maintenance: true,
              },
            ]
          : [],
      )
      .sort((x, y) => ipToInt(x.address) - ipToInt(y.address)),
  );
  for (const d of devices)
    // At another place, or with an address that is not of its network.
    if (d.address && (!d.network || !containsIp(d.network.subnet, d.address)))
      rows.push({
        address: d.address,
        device: d.label,
        port: '',
        ...placeOf(config, plan, d),
        suggested: false,
      });
  return rows;
}

/** Name of a row's network. */
export function networkName(row: Pick<AddressRow, 'network'>, locale: Locale): string {
  const M = MESSAGES[locale];
  if (row.network === null) return M.engine.network.ipPlan.elsewhere;
  if (row.network === 'outside') return M.engine.network.ipPlan.outside;
  if (row.network === 'oob') return M.engine.network.ipPlan.oob;
  if (typeof row.network === 'object') return row.network.vnet;
  return M.common.labels.trafficRole[row.network];
}

/** Whether an address of the design belongs to a server that was read and does not have it. */
export function addressMissing(config: ProjectConfig, servers: Record<string, ServerFacts>) {
  const nodes = allNodes(config);
  return (r: Pick<AddressRow, 'address' | 'device' | 'maintenance'>): boolean => {
    if (r.maintenance) return false;
    const node = nodes.find((n) => n.hostname === r.device);
    const f = node && currentReads(servers)[String(node.index)];
    if (!f || !config.meta.running || f.live.ifaces.length === 0) return false;
    const has = f.live.ifaces.flatMap((i) => i.addrs.map((a) => a.split('/')[0]));
    return !has.includes(r.address.split('/')[0]!);
  };
}

/** The list as CSV, to import into an IPAM. */
export function addressCsv(
  config: ProjectConfig,
  plan: NetworkPlan,
  locale: Locale,
  servers: Record<string, ServerFacts> = {},
): string {
  const t = MESSAGES[locale].engine.network.ipPlan;
  const isMissing = addressMissing(config, servers);
  const real = config.meta.running === true && Object.keys(currentReads(servers)).length > 0;
  const isUnread = (r: AddressRow) => real && allNodes(config).some((n) => n.hostname === r.device && !currentReads(servers)[String(n.index)]); // prettier-ignore
  /** Storages the design has and no server. */
  const gone = real ? notThere(config, plan, servers).storages : new Set<string>();
  return csvFile(
    t.csvHeader,
    addressList(config, plan, locale)
      .map((r) => [
        r.address,
        r.device,
        r.port,
        networkName(r, locale),
        r.vlan ?? '',
        r.subnet ?? '',
        r.suggested ? t.suggested : isMissing(r) ? t.notThere : isUnread(r) ? t.unread : [...gone].some((id) => r.device === id || r.device.endsWith(` ${id}`)) ? t.noStorage : '', // prettier-ignore
      ])
      .concat(
        // The firewall can be set up from this list: what it lacks has to stand in it.
        openGateways(config).map((v) => ['', t.vnetGateway(v.id), '', v.id, config.network.sdn.zoneType === 'vlan' ? (v.tag ?? '') : '', v.subnet, t.notEntered]), // prettier-ignore
      ),
  );
}

type Network = TrafficRole | 'oob';

/** What is wrong with the networks themselves: nothing works until it is fixed. */
export type SubnetProblem =
  | { code: 'overlap'; a: Network; b: Network }
  /** The servers would have the same address twice. */
  | { code: 'bridgeOverlap'; bridge: string; b: Network }
  | { code: 'netOverlap'; a: string; b: string }
  | { code: 'netVlan'; net: string; vlan: number }
  | { code: 'gatewayOutside'; gateway: string; subnet: string }
  | { code: 'gatewayIsServer'; gateway: string; host: string }
  | { code: 'serversDontFit'; network: TrafficRole; subnet: string }
  | { code: 'sameAddress'; address: string; a: string; b: string }
  /** Maintenance ports that get no address any more. */
  | { code: 'oobDontFit'; subnet: string; ports: number };

/** Of the VMs: the main one, those beside it, and the VNets. */
/** The network of the VMs that has this subnet too, by its name; '' = the first one of the plan. */
const guestNetOf = (config: ProjectConfig, subnet: string): string =>
  [
    ...(config.network.stack === 'sdn' ? config.network.sdn.vnets.map((v) => ({ name: v.alias || v.id, subnet: v.subnet })) : []), // prettier-ignore
    ...(config.network.guestVlans ?? []).map((v) => ({ name: v.name || `VLAN ${v.vlan}`, subnet: v.subnet })), // prettier-ignore
  ].find((v) => v.subnet && overlaps(v.subnet, subnet))?.name ?? '';

const guestSubnets = (config: ProjectConfig, plan: NetworkPlan): string[] =>
  [
    ...(config.network.stack === 'sdn'
      ? config.network.sdn.vnets.map((v) => v.subnet)
      : plan.assignments.filter((a) => a.role === 'vm').map((a) => a.subnet)),
    ...(config.network.guestVlans ?? []).map((v) => v.subnet),
  ].filter(Boolean);

export function subnetProblems(config: ProjectConfig, plan: NetworkPlan): SubnetProblem[] {
  const out: SubnetProblem[] = [];
  const { gateway } = config.network.addressing;
  const { oob } = config.network;
  const own = ownNetworks(plan);
  const nets: { name: Network; subnet: string }[] = [
    ...own.map((a) => ({ name: a.role, subnet: a.subnet })),
    // In the network of the management it is none of its own, and nothing overlaps.
    ...(oob.placement === 'none' || inManagement(config) ? [] : [{ name: 'oob' as const, subnet: oob.subnet }]), // prettier-ignore
  ];
  const { vlans } = config.network.addressing;
  const oneVlan = (a: { name: Network }, b: { name: Network }) =>
    a.name === 'oob' || b.name === 'oob' || vlans[a.name].id === vlans[b.name].id;
  nets.forEach((a, i) => {
    for (const b of nets.slice(i + 1))
      // On a running cluster two kinds of traffic can share one network, but not in two VLANs:
      // the server would have the subnet on two interfaces.
      if (config.meta.running && networkCidr(a.subnet) === networkCidr(b.subnet) && oneVlan(a, b))
        continue;
      else if (overlaps(a.subnet, b.subnet)) out.push({ code: 'overlap', a: a.name, b: b.name });
  });
  if (!config.meta.running)
    for (const { name, subnet } of config.network.bridges ?? []) {
      const twin = subnet && [...nets, ...own.filter((a) => a.role === 'vm').map((a) => ({ name: a.role, subnet: a.subnet }))].find((n) => overlaps(n.subnet, subnet)); // prettier-ignore
      if (twin) out.push({ code: 'bridgeOverlap', bridge: name, b: twin.name });
      else if (subnet && guestSubnets(config, plan).some((x) => overlaps(x, subnet)))
        out.push(guestNetOf(config, subnet) ? { code: 'netOverlap', a: name, b: guestNetOf(config, subnet) } : { code: 'bridgeOverlap', bridge: name, b: 'vm' }); // prettier-ignore
    }
  if (!config.meta.running)
    (config.network.serverNets ?? []).forEach((n, i, all) => {
      const label = netLabel(n);
      const twin = n.subnet && nets.find((x) => overlaps(x.subnet, n.subnet));
      const same = all
        .slice(0, i)
        .find((x) => n.subnet && x.subnet && overlaps(x.subnet, n.subnet));
      if (twin) out.push({ code: 'bridgeOverlap', bridge: label, b: twin.name });
      else if (same) out.push({ code: 'netOverlap', a: netLabel(same), b: label });
      else if (n.subnet && guestSubnets(config, plan).some((x) => overlaps(x, n.subnet)))
        out.push(guestNetOf(config, n.subnet) ? { code: 'netOverlap', a: label, b: guestNetOf(config, n.subnet) } : { code: 'bridgeOverlap', bridge: label, b: 'vm' }); // prettier-ignore
    });
  // One whose VLAN something else has is on no server.
  for (const n of config.network.serverNets ?? [])
    if (
      config.network.switch.vlan8021q &&
      plan.bridges[0]?.port &&
      !plan.nets.some((x) => x.id === n.id)
    )
      out.push({ code: 'netVlan', net: netLabel(n), vlan: n.vlan });
  // The guests of a bridge may live in a network of the servers, but not in a second VLAN with
  // the same addresses.
  const vm = plan.assignments.find((a) => a.role === 'vm');
  if (vm && config.network.stack === 'linux' && !config.meta.running) {
    const vlanOf = (name: Network) =>
      name === 'oob' ? oob.vlan : (own.find((a) => a.role === name)?.vlan ?? null);
    for (const n of nets)
      if (overlaps(n.subnet, vm.subnet) && vlanOf(n.name) !== vm.vlan)
        out.push({ code: 'overlap', a: n.name, b: 'vm' });
  } else if (
    config.network.stack === 'sdn' &&
    oob.placement !== 'none' &&
    !inManagement(config) &&
    !config.meta.running
  ) {
    // prettier-ignore
    if (config.network.sdn.vnets.some((v) => v.subnet && overlaps(v.subnet, oob.subnet)))
      out.push({ code: 'overlap', a: 'oob', b: 'vm' });
  }
  const noAddress = oob.placement === 'none' ? 0 : oobPlan(config).ports.filter((p) => !p.address).length; // prettier-ignore
  if (noAddress > 0)
    out.push({ code: 'oobDontFit', subnet: networkCidr(maintenanceNet(config).subnet), ports: noAddress }); // prettier-ignore
  const nodes = allNodes(config);
  for (const a of own)
    if (nodes.some((n) => !nodeIp(n, a.role, a.subnet)))
      out.push({ code: 'serversDontFit', network: a.role, subnet: networkCidr(a.subnet) });
  for (const a of own) {
    const by = new Map<string, string>();
    for (const n of nodes) {
      const ip = nodeIp(n, a.role, a.subnet);
      if (!ip) continue;
      const other = by.get(ip);
      if (other) out.push({ code: 'sameAddress', address: ip, a: other, b: n.hostname });
      else by.set(ip, n.hostname);
    }
  }
  const management = networkOf(plan, 'management');
  if (management) {
    if (!isHost(management.subnet, gateway))
      out.push({ code: 'gatewayOutside', gateway, subnet: networkCidr(management.subnet) });
    const host = nodes.find((n) => roleIp(plan, 'management', n) === gateway);
    if (host) out.push({ code: 'gatewayIsServer', gateway, host: host.hostname });
  }
  return out;
}

/** In the subnet, and not its network or broadcast address. */
function isHost(subnet: string, ip: string): boolean {
  const { network, size } = parseCidr(subnet);
  const id = ipToInt(ip) - network;
  return containsIp(subnet, ip) && id > 0 && id < size - 1;
}

export interface DeviceConflict {
  /** The device whose address was entered: the one to change. */
  key: string;
  address: string;
  device: string;
  other: string;
}

/** The line of a device in the table of the addresses. */
export const deviceField = (key: string) => `network.addressing.devices.${key}`;
/** Devices whose address is entered with the device itself as well. */
const ENTERED: Record<string, { step: WizardStep; field: string }> = {
  pbs: { step: 'backup', field: 'backup.pbsAddress' },
  offsite: { step: 'backup', field: 'backup.offsiteAddress' },
  qdevice: { step: 'servers', field: 'cluster.qdeviceAddress' },
  pdm: { step: 'operations', field: 'manager.address' },
};
export const enteredAt = (devices: readonly { key: string }[]) =>
  devices.flatMap((d) => ENTERED[d.key] ?? []);

/** A NAS is often looked after at the very address it serves its files from. */
export const sameBox = (
  port: { id: string; device: string; address: string | null },
  devices: readonly { label: string; address: string }[],
): boolean =>
  port.id.startsWith('nas-') &&
  devices.some((d) => d.address === port.address && d.label === port.device);

/**
 * Entered device addresses something else already has. The witness may share the address of
 * the backup server or a NAS: it often runs on that very machine.
 */
export function deviceConflicts(
  config: ProjectConfig,
  plan: NetworkPlan,
  locale: Locale = 'en',
): DeviceConflict[] {
  const t = MESSAGES[locale].engine.network.ipPlan;
  const devices = planDevices(config, plan, locale).filter((d) => d.address);
  const fixed = new Map<string, string>();
  for (const p of oobPlan(config, locale).ports)
    if (p.address && !sameBox(p, devices)) fixed.set(p.address, `${p.device} (${p.port})`);
  for (const v of vnetGateways(config)) fixed.set(v.gateway, t.vnetGateway(v.id));
  for (const n of allNodes(config))
    for (const a of ownNetworks(plan)) {
      const ip = roleIp(plan, a.role, n);
      if (ip) fixed.set(ip, n.hostname);
    }
  for (const n of allNodes(config))
    for (const x of plan.nets) {
      const ip = netIp(x, n);
      if (ip) fixed.set(ip, n.hostname);
    }
  const { gateway } = config.network.addressing;
  fixed.set(gateway, t.gateway);
  /** The router has the address of the gateway: it is the same thing. */
  const isGateway = (d: PlanDevice) => {
    const { ref } = d;
    if (ref.kind !== 'own' || d.address !== gateway) return false;
    return /^router/.test(config.network.devices?.find((o) => o.id === ref.id)?.device ?? '');
  };
  const out: DeviceConflict[] = [];
  // In the network of the management a controller can have been given the address of its own server.
  if (inManagement(config))
    for (const p of oobPlan(config, locale).ports) {
      const other = p.address ? fixed.get(p.address) : undefined;
      const label = `${p.device} (${p.port})`;
      if (other && other !== label) out.push({ key: p.id, address: p.address!, device: label, other }); // prettier-ignore
    }
  devices.forEach((d, i) => {
    const other =
      (isGateway(d) ? undefined : fixed.get(d.address)) ??
      devices
        .slice(0, i)
        .find(
          (o) => o.address === d.address && !(o.ref.kind === 'qdevice' && d.ref.kind !== 'portal'),
        )?.label;
    if (other) out.push({ key: d.key, address: d.address, device: d.label, other });
  });
  return out;
}

/** Entered addresses outside the network the device belongs in. The witness may be anywhere. */
export const outsideDevices = (
  config: ProjectConfig,
  plan: NetworkPlan,
  locale: Locale = 'en',
): PlanDevice[] =>
  planDevices(config, plan, locale).filter(
    (d) =>
      d.ref.kind !== 'qdevice' && d.address && d.network && !isHost(d.network.subnet, d.address) && !serverNetOf(config, d.address), // prettier-ignore
  );

/** Devices at another place whose address is one of a network that is here: nobody gets there. */
export const farDevicesHere = (
  config: ProjectConfig,
  plan: NetworkPlan,
  locale: Locale = 'en',
): PlanDevice[] => {
  const here = addressNetworks(config, plan);
  return planDevices(config, plan, locale).filter(
    (d) =>
      (d.ref.kind === 'pbs' || d.ref.kind === 'offsite') &&
      d.network === null &&
      d.address &&
      here.some((n) => containsIp(n.subnet, d.address)),
  );
};
