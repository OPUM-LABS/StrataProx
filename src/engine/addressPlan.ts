import { upsRooms, withUps } from '../model/ups.ts';
import { deviceLabel } from './deviceList.ts';
import { usesPbs } from '../model/backupTargets.ts';
import { withName } from '../model/naming.ts';
import { MESSAGES } from '../i18n/messages.ts';
import type { Locale } from '../i18n/types.ts';
import { csvFile } from '../lib/csv.ts';
import { containsIp, intToIp, ipToInt, networkCidr, overlaps, parseCidr } from '../lib/ipv4.ts';
import { isMetro, usesHba } from '../model/derive.ts';
import { planStorages, type PlanStorage } from '../model/extraStorage.ts';
import { MAX_NODES, type ProjectConfig, type TrafficRole } from '../model/schema.ts';
import type { NetworkPlan, RoleAssignment } from './networkGenerator.ts';
import { allNodes, nodeIp, roleIp } from './networkRenderer.ts';
import { oobPlan } from './oobPlan.ts';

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
  | { kind: 'ups'; room: 'a' | 'b'; index: number }
  /** A NAS or a SAN portal; `extra` = index in `storage.extra`, undefined for the main one. */
  | { kind: 'nas' | 'portal'; extra?: number; index: number };

export interface PlanDevice {
  key: string;
  ref: DeviceRef;
  label: string;
  /** Network it belongs in; null for a backup server at another site. */
  network: RoleAssignment | null;
  /** '' = not decided yet. */
  address: string;
  /** A free address in its network, while none is entered. */
  suggestion: string | null;
}

/** Portals the commands of a SAN need: one per array for iSCSI, one per path for NVMe. */
export function portalCount(config: ProjectConfig, p: PlanStorage): number {
  if (p.kind !== 'shared-block' || usesHba(p.blockProtocol)) return 0;
  const arrays = p.main && isMetro(config.storage) ? 2 : 1;
  return arrays * (p.blockProtocol === 'iscsi' ? 1 : p.paths);
}

/** The assignment whose subnet a role's traffic really uses. */
function networkOf(plan: NetworkPlan, role: TrafficRole): RoleAssignment | null {
  const a = plan.assignments.find((x) => x.role === role);
  const owner = a?.sharesAddressWith
    ? plan.assignments.find((x) => x.role === a.sharesAddressWith)
    : a;
  return owner?.hostAddressed ? owner : null;
}

/** Networks with an address of their own on the servers. */
const ownNetworks = (plan: NetworkPlan) =>
  plan.assignments.filter((a) => a.hostAddressed && !a.sharesAddressWith);

/** SDN networks with a gateway address, when SDN is used. */
const vnetGateways = (config: ProjectConfig) =>
  config.network.stack === 'sdn' ? config.network.sdn.vnets.filter((v) => v.gateway) : [];

/** A free host address: from .5 up, leaving room for servers added later. */
function freeAddress(config: ProjectConfig, subnet: string, taken: Set<number>): string | null {
  const { network, size } = parseCidr(subnet);
  const first = config.network.addressing.firstHostId;
  const free = (id: number) => id < size - 1 && !taken.has(network + id);
  const forServers = (id: number) => id >= first && id < first + MAX_NODES;
  const last = Math.min(size - 2, 4096);
  for (let id = 5; id <= last; id++) if (!forServers(id) && free(id)) return intToIp(network + id);
  for (let id = 2; id <= last; id++) if (free(id)) return intToIp(network + id);
  return null;
}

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
  // Only one that was entered: with USB, or before it is bought, there is none.
  if (config.power.connection === 'network')
    for (const { room, units } of upsRooms(config))
      units.forEach(({ name: key, address }, index) => {
        if (address)
          add(key, { kind: 'ups', room, index }, withName(config, deviceLabel(config, key, locale), key), management, address); // prettier-ignore
      });
  const storage = networkOf(plan, 'storage') ?? management;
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
        storage,
        p.addresses[i] ?? '',
      );
    }
  }

  const { gateway, dnsServer } = config.network.addressing;
  const taken = new Set(
    [
      gateway,
      dnsServer,
      ...vnetGateways(config).map((v) => v.gateway),
      ...allNodes(config).flatMap((n) => ownNetworks(plan).map((a) => roleIp(plan, a.role, n))),
      ...oobPlan(config).ports.map((p) => p.address),
      ...out.map((d) => d.address),
    ].flatMap((ip) => (ip ? [ipToInt(ip)] : [])),
  );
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
    else if (ref.kind === 'pdm') {
      if (next.manager) next.manager.address = address;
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
  /** Traffic role, `oob` or a VNet ID; null = outside the plan's networks. */
  network: TrafficRole | 'oob' | { vnet: string } | null;
  vlan: number | null;
  subnet: string | null;
  /** Only suggested: nobody has confirmed it. */
  suggested: boolean;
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
    const base = { network: a.role, vlan: a.vlan, subnet: networkCidr(a.subnet) };
    const here: AddressRow[] = [];
    if (a.role === 'management')
      here.push({ ...base, address: gateway, device: t.gateway, port: '', suggested: false });
    for (const n of allNodes(config)) {
      const address = roleIp(plan, a.role, n);
      if (address)
        here.push({ ...base, address, device: n.hostname, port: a.iface, suggested: false });
    }
    for (const d of devices) {
      const address = d.address || d.suggestion;
      if (address && d.network === a)
        here.push({ ...base, address, device: d.label, port: '', suggested: !d.address });
    }
    rows.push(...here.sort((x, y) => ipToInt(x.address) - ipToInt(y.address)));
  }
  for (const v of vnetGateways(config))
    rows.push({
      address: v.gateway,
      device: t.vnetGateway(v.id),
      port: '',
      network: { vnet: v.id },
      vlan: config.network.sdn.zoneType === 'vlan' ? v.tag : null,
      subnet: v.subnet && networkCidr(v.subnet),
      suggested: false,
    });
  const oob = oobPlan(config, locale);
  rows.push(
    ...oob.ports
      .flatMap((p): AddressRow[] =>
        p.address
          ? [
              {
                address: p.address,
                device: p.device,
                port: p.port,
                network: 'oob',
                vlan: oob.placement === 'shared' ? oob.vlan : null,
                subnet: networkCidr(oob.subnet),
                suggested: false,
              },
            ]
          : [],
      )
      .sort((x, y) => ipToInt(x.address) - ipToInt(y.address)),
  );
  for (const d of devices)
    if (d.address && !d.network)
      rows.push({
        address: d.address,
        device: d.label,
        port: '',
        network: null,
        vlan: null,
        subnet: null,
        suggested: false,
      });
  return rows;
}

/** Name of a row's network. */
export function networkName(row: AddressRow, locale: Locale): string {
  const M = MESSAGES[locale];
  if (row.network === null) return M.engine.network.ipPlan.elsewhere;
  if (row.network === 'oob') return M.engine.network.ipPlan.oob;
  if (typeof row.network === 'object') return row.network.vnet;
  return M.common.labels.trafficRole[row.network];
}

/** The list as CSV, to import into an IPAM. */
export function addressCsv(config: ProjectConfig, plan: NetworkPlan, locale: Locale): string {
  const t = MESSAGES[locale].engine.network.ipPlan;
  return csvFile(
    t.csvHeader,
    addressList(config, plan, locale).map((r) => [
      r.address,
      r.device,
      r.port,
      networkName(r, locale),
      r.vlan ?? '',
      r.subnet ?? '',
      r.suggested ? t.suggested : '',
    ]),
  );
}

type Network = TrafficRole | 'oob';

/** What is wrong with the networks themselves: nothing works until it is fixed. */
export type SubnetProblem =
  | { code: 'overlap'; a: Network; b: Network }
  | { code: 'gatewayOutside'; gateway: string; subnet: string }
  | { code: 'gatewayIsServer'; gateway: string; host: string }
  | { code: 'serversDontFit'; network: TrafficRole; subnet: string }
  | { code: 'sameAddress'; address: string; a: string; b: string }
  /** Maintenance ports that get no address any more. */
  | { code: 'oobDontFit'; subnet: string; ports: number };

export function subnetProblems(config: ProjectConfig, plan: NetworkPlan): SubnetProblem[] {
  const out: SubnetProblem[] = [];
  const { gateway } = config.network.addressing;
  const { oob } = config.network;
  const own = ownNetworks(plan);
  const nets: { name: Network; subnet: string }[] = [
    ...own.map((a) => ({ name: a.role, subnet: a.subnet })),
    ...(oob.placement === 'none' ? [] : [{ name: 'oob' as const, subnet: oob.subnet }]),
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
  // The guests of a bridge may live in a network of the servers, but not in a second VLAN with
  // the same addresses.
  const vm = plan.assignments.find((a) => a.role === 'vm');
  if (vm && config.network.stack === 'linux' && !config.meta.running) {
    const vlanOf = (name: Network) =>
      name === 'oob' ? oob.vlan : (own.find((a) => a.role === name)?.vlan ?? null);
    for (const n of nets)
      if (overlaps(n.subnet, vm.subnet) && vlanOf(n.name) !== vm.vlan)
        out.push({ code: 'overlap', a: n.name, b: 'vm' });
  } else if (config.network.stack === 'sdn' && oob.placement !== 'none' && !config.meta.running) {
    if (config.network.sdn.vnets.some((v) => v.subnet && overlaps(v.subnet, oob.subnet)))
      out.push({ code: 'overlap', a: 'oob', b: 'vm' });
  }
  const noAddress = oob.placement === 'none' ? 0 : oobPlan(config).ports.filter((p) => !p.address).length; // prettier-ignore
  if (noAddress > 0)
    out.push({ code: 'oobDontFit', subnet: networkCidr(oob.subnet), ports: noAddress });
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
  address: string;
  device: string;
  other: string;
}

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
    if (p.address) fixed.set(p.address, `${p.device} (${p.port})`);
  for (const v of vnetGateways(config)) fixed.set(v.gateway, t.vnetGateway(v.id));
  for (const n of allNodes(config))
    for (const a of ownNetworks(plan)) {
      const ip = roleIp(plan, a.role, n);
      if (ip) fixed.set(ip, n.hostname);
    }
  fixed.set(config.network.addressing.gateway, t.gateway);
  const out: DeviceConflict[] = [];
  devices.forEach((d, i) => {
    const other =
      fixed.get(d.address) ??
      devices
        .slice(0, i)
        .find(
          (o) => o.address === d.address && !(o.ref.kind === 'qdevice' && d.ref.kind !== 'portal'),
        )?.label;
    if (other) out.push({ address: d.address, device: d.label, other });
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
      d.ref.kind !== 'qdevice' && d.address && d.network && !isHost(d.network.subnet, d.address),
  );
