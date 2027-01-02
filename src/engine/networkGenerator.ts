// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { omit } from '../lib/omit.ts';
import { hostIp, networkCidr } from '../lib/ipv4.ts';
import { DEFAULT_BRIDGE } from '../model/schema.ts';
import { NIC_SPEED_GBPS, NIC_SPEED_LABEL, derive, type Derived } from '../model/derive.ts';
import { MESSAGES } from '../i18n/messages.ts';
import type { Locale } from '../i18n/types.ts';
import { configForNode, namedNics, nodeNicNames } from '../model/nicNames.ts';
import type {
  MeshMode,
  NicSpeed,
  PortLink,
  PortRole,
  ProjectConfig,
  TrafficRole,
  SdnZoneType,
  Vlan,
} from '../model/schema.ts';
import { dedicatedStorageInEffect, jumboInEffect, twoStorageNetworks } from '../model/inactive.ts';
import { hasCeph, onEthernet, planStorages } from '../model/extraStorage.ts';
import { bondSwitches, canLacp, lacpAcross, pickedFor } from '../model/switches.ts';

/**
 * Network planner: turns the NIC inventory and constraints into a concrete layout of
 * bonds, bridges, VLAN interfaces and traffic-role assignments. Pure and deterministic,
 * so the same config always yields the same plan (snapshot-tested).
 *
 * Rendering of /etc/network/interfaces and FRR configs lives in networkRenderer.ts.
 *
 * Allocation strategy (PLAN.md §7.2), in order:
 *  1. Full mesh: reserve the (n−1) fastest NICs as direct node-to-node ports.
 *  2. Corosync: with ≥ 3 remaining NICs and a slower NIC available (or an odd one out),
 *     dedicate the slowest NIC to Corosync link0.
 *  3. Pair same-speed NICs into bonds (802.3ad with LACP, otherwise active-backup).
 *  4. Frontend (vmbr0, VM traffic) → fastest link.
 *     Storage-class traffic (Ceph / iSCSI / NFS / replication) → next fast link, else mesh,
 *     else shares the frontend link via VLAN. A single port next to a bond only when the
 *     project asks for a dedicated storage network; RoCE only goes to RDMA-capable ports.
 *     Ceph cluster network → a further spare fast link, as redundant as the storage link.
 *     Management → slowest spare link, else vmbr0.
 *  5. Corosync link0/link1 → on two different physical paths where possible.
 *  6. Within each link, roles are tagged with their VLAN when the link is shared and the
 *     switch supports 802.1Q; otherwise they share one untagged address.
 */

export type BondMode = '802.3ad' | 'active-backup' | 'broadcast';

export interface PlanNic {
  /** Interface name in the generated configs: the user's name, else `slot`. */
  name: string;
  /** Automatic name `nicN` (position in plan order, slowest first). */
  slot: string;
  /** Position in the inventory as `group.position` (what `network.portLayout` refers to). */
  ref: string;
  speed: NicSpeed;
  gbps: number;
  /** Supports RDMA (RoCE v2): set on its NIC row. */
  rdma: boolean;
}

export type LinkPurpose =
  | 'frontend'
  | 'storage'
  | 'cephCluster'
  | 'management'
  | 'corosync'
  | 'bridge'
  | 'server'
  | 'unused';

export interface Link {
  /** Interface carrying traffic: a NIC name (`nic0`) or bond (`bond0`). */
  name: string;
  kind: 'nic' | 'bond';
  members: PlanNic[];
  /** Speed of one member in Gbit/s. */
  gbps: number;
  bondMode?: BondMode;
  purposes: LinkPurpose[];
  /** Name of the Linux bridge on top of this link, if any. */
  bridge?: string;
  /** As in `PortLink`: the VLAN somebody wants untagged, and those let through as well. */
  native?: number | null;
  plain?: true;
  /**
   * The VMs on a further bridge here go untagged, in a VLAN without a number: no network of the
   * servers does, and nobody said that nothing is to.
   */
  open?: true;
  /** Its cable goes to the router of the internet line: the switches know nothing of it. */
  to?: 'router';
  vlans?: number[];
  /** Networks of `network.serverNets` that are here. */
  nets?: string[];
  mtu: number;
}

export interface Bridge {
  name: string;
  /** '' = on no port, only inside the server. */
  port: string;
  /** One beside the main bridge: what it is for, and the network the servers are in on it. */
  more?: { note: string; subnet: string };
  vlanAware: boolean;
  mtu: number;
}

export interface RoleAssignment {
  role: TrafficRole;
  /** Physical carrier (`bond1`, `nic0`) or `mesh`. */
  link: string;
  /** Interface holding the host address: `vmbr0`, `vmbr0.20`, `bond1`, `lo`… */
  iface: string;
  /** VLAN tag on the wire; null = untagged. For VM traffic without SDN: the default VM VLAN. */
  vlan: number | null;
  /** VM traffic with SDN: the VNet this row stands for (one row per VNet). */
  vnet?: string;
  /** VNI of a VNet in a VXLAN or EVPN zone; such a VNet has no VLAN on the wire. */
  vni?: number;
  subnet: string;
  /** False for VM traffic (the host has no address in guest networks). */
  hostAddressed: boolean;
  /** Set when this role reuses the address of another role on the same link. */
  sharesAddressWith?: TrafficRole;
  mtu: number;
  note?: string;
}

/** A Linux VLAN of the servers beside those with a role. */
export interface PlanNet {
  id: string;
  name: string;
  vlan: number;
  /** '' = the servers have no address there. */
  subnet: string;
  /** Physical carrier; '' = its bridge has no port. */
  link: string;
  iface: string;
}

/** The address of a server in one of them, with its length; null = it has none. */
export function netAddress(net: { subnet: string }, node: { hostId: number }): string | null {
  const ip = net.subnet ? hostIp(net.subnet, node.hostId) : null;
  return ip && `${ip}/${net.subnet.split('/')[1]}`;
}

export interface MeshCable {
  a: { node: number; port: string };
  b: { node: number; port: string };
}

export interface MeshPlan {
  mode: MeshMode;
  /** Mesh port names, identical on every node. */
  ports: string[];
  /** Role whose subnet the mesh addresses come from (cephPublic or migration). */
  role: TrafficRole;
  subnet: string;
  mtu: number;
  /** Physical cabling: one entry per cable. Node numbers are 1-based. */
  cabling: MeshCable[];
  /** peers[node-1][portIndex] = 1-based peer node number reached through that port. */
  peers: number[][];
}

export interface NetworkPlan {
  nics: PlanNic[];
  links: Link[];
  bridges: Bridge[];
  assignments: RoleAssignment[];
  /** Networks of the servers with a job of their own (engine/serverNets.ts). */
  nets: PlanNet[];
  mesh?: MeshPlan;
  /**
   * Traffic that had to go into the network of another one, though nobody chose that: both are
   * on the same port with the same VLAN, or without one. `vlan` is that VLAN.
   */
  merged: { role: TrafficRole; into: TrafficRole; vlan: number | null }[];
  /** Things the user should know about this layout (fallbacks, limitations). */
  notes: string[];
  derived: Derived;
}

/** VXLAN adds 50 bytes of headers; guests must use the underlay MTU minus this. */
export const VXLAN_OVERHEAD = 50;
/** True for zones whose VNet tag is a VXLAN VNI rather than an 802.1Q VLAN ID. */
export const usesVni = (type: SdnZoneType) => type === 'vxlan' || type === 'evpn';

/** The VLAN of a row as the tables show it: the tag, a VNet's VNI, or `untagged`. */
export const vlanLabel = (
  a: RoleAssignment,
  untagged: string,
  /** The one the switch gives it, where that is known (engine/plainVlans.ts). */
  number: number | null = null,
): string | number =>
  a.vlan ??
  (number !== null ? `${number} (${untagged})` : a.vni ? `VNI ${a.vni}` : a.vnet ? '—' : untagged);

const ROLE_PRIORITY: TrafficRole[] = [
  'management',
  'storage',
  'storage2',
  'cephPublic',
  'cephCluster',
  'migration',
  'backup',
  'corosync0',
  'corosync1',
];

const STORAGE_CLASS: ReadonlySet<TrafficRole> = new Set([
  'storage',
  'storage2',
  'cephPublic',
  'cephCluster',
]);

/**
 * Plans the network. All nodes share one layout; `node` (1-based) only changes the
 * interface names to that node's own names, or its ports to the node's own ones (see
 * `planForNode`).
 */
export function planNetwork(
  shared: ProjectConfig,
  node?: number,
  locale: Locale = 'en',
): NetworkPlan {
  const config = node === undefined ? shared : configForNode(shared, node);
  const t = MESSAGES[locale].engine.network.notes;
  const d = derive(config);
  const { network, storage } = config;
  const vlans = network.addressing.vlans;
  const vlanCapable = network.switch.vlan8021q;
  const notes: string[] = [];

  // --- NIC inventory, slowest first -----------------------------------------------
  const nics: PlanNic[] = namedNics(config, node).map((n) => ({
    name: n.name,
    slot: n.slot,
    ref: `${n.group}.${n.position}`,
    speed: n.speed,
    gbps: NIC_SPEED_GBPS[n.speed],
    rdma: network.nicGroups[n.group]?.rdma ?? false,
  }));

  // --- Which traffic exists? --------------------------------------------------------
  // Every storage of the plan, the main one and the extra ones (v1.13 item 4).
  const storages = planStorages(config);
  const ceph = hasCeph(config);
  const ethernetSharedStorage = storages.some(onEthernet);
  const storageRoles: TrafficRole[] = [];
  if (ceph) storageRoles.push('cephPublic');
  if (ethernetSharedStorage) storageRoles.push('storage');
  if (twoStorageNetworks(config)) storageRoles.push('storage2');
  if (d.isCluster) storageRoles.push('migration');
  const sans = new Set(
    storages.filter((p) => p.kind === 'shared-block').map((p) => p.blockProtocol),
  );
  if (sans.has('fc') || sans.has('nvme-fc')) notes.push(t.fibreChannel);
  if (sans.has('nvme-roce')) notes.push(t.roceNics);
  if (sans.has('sas')) notes.push(t.sasStorage);

  const sharing = sharedNetworks(config, d, storageRoles);

  // --- 1.–4. Links and their purposes: automatic, or as the user assigned them -----
  const bondMode: BondMode = network.switch.lacp8023ad ? '802.3ad' : 'active-backup';
  // More ports in one server make no second Ceph network there: nobody else would be in it.
  const alone = node !== undefined && ceph && !d.isFullMesh && network.nodePorts?.[String(node)] !== undefined && !network.portLayout && !planNetwork(shared).assignments.some((a) => a.role === 'cephCluster' && !a.sharesAddressWith); // prettier-ignore
  const ctx: LayoutContext = { config, d, nics, storageRoles, shared: sharing, bondMode, notes, t, node, alone }; // prettier-ignore
  const { mesh, links, frontend, storageLink, storageLink2, cephClusterLink, mgmtLink, placed } =
    network.portLayout ? manualLayout(ctx, network.portLayout) : autoLayout(ctx);
  if (network.portLayout) notes.push(t.manualLayout);

  // A bond somebody put on other switches: they say whether it can use all its links at once.
  for (const l of links) {
    if (l.kind !== 'bond' || pickedFor(config, l.members, node).every((i) => i === null)) continue;
    const able = lacpAcross(config, bondSwitches(config, l.members, node));
    if (l.bondMode === '802.3ad' && !able) l.bondMode = 'active-backup';
    else if (able && !network.portLayout) l.bondMode = '802.3ad';
  }

  // Free ports stay free: a bond over them that nobody asked for would stand in the files of the
  // servers, and in no port plan.
  if (!network.portLayout)
    links.splice(0, links.length, ...links.flatMap((l): Link[] =>
      l.kind === 'bond' && l.purposes.length === 0 && !l.bridge
        ? l.members.map((m) => ({ ...omit(l, 'bondMode'), name: m.name, kind: 'nic', members: [m], purposes: [] }))
        : [l],
    )); // prettier-ignore
  for (const l of links) if (l.purposes.length === 0) l.purposes.push('unused');
  const unused = links.filter((l) => l.purposes.includes('unused'));
  if (unused.length > 0) {
    notes.push(t.unusedLinks(unused.map((l) => l.name)));
  }

  // Bridge on the frontend link.
  const bridges: Bridge[] = [];
  if (frontend) {
    const name = network.bridge ?? DEFAULT_BRIDGE;
    (frontend as Link).bridge = name;
    bridges.push({
      name,
      port: (frontend as Link).name,
      vlanAware: vlanCapable && config.backup.features.vlanAwareBridges,
      mtu: 1500,
    });
  }

  // Bridges beside it; on a port only where the assignment of the ports says so.
  for (const b of network.bridges ?? []) {
    const on = links.find((l) => l !== frontend && l.bridge === b.name);
    bridges.push({
      name: b.name,
      port: on?.name ?? '',
      more: { note: b.note, subnet: b.subnet },
      vlanAware: b.vlanAware,
      mtu: 1500,
    });
  }

  // --- 5. Role → link mapping --------------------------------------------------------
  const roleLinks = new Map<TrafficRole, Link | 'mesh'>();
  const fe = frontend as Link | undefined;
  if (fe) roleLinks.set('management', mgmtLink as Link);
  for (const role of storageRoles) {
    const own = role === mesh?.role ? undefined : placed?.[role];
    if (own) roleLinks.set(role, own);
    else if (mesh && (role === mesh.role || role === 'migration' || role === 'cephPublic'))
      roleLinks.set(role, 'mesh');
    else if (role === 'storage2' && storageLink2) roleLinks.set(role, storageLink2);
    else if (storageLink) roleLinks.set(role, storageLink as Link);
    else if (fe) roleLinks.set(role, fe);
  }
  if (ceph && cephClusterLink) roleLinks.set('cephCluster', cephClusterLink as Link);
  const follow = (role: TrafficRole) => {
    const link = roleLinks.get(sharing.get(role)!);
    if (link) roleLinks.set(role, link);
  };
  for (const role of storageRoles) if (sharing.has(role)) follow(role);

  if (d.isCluster && fe) {
    const candidates: Link[] = [];
    const add = (l: Link | undefined) => l && !candidates.includes(l) && candidates.push(l);
    add(placed ? placed.corosync0 : links.find((l) => l.purposes.includes('corosync')));
    add(mgmtLink as Link);
    add(fe);
    add(storageLink as Link | undefined);
    links.forEach(add);
    roleLinks.set('corosync0', candidates[0]!);
    if (sharing.has('corosync0')) follow('corosync0');
    const other = candidates.find((l) => l !== roleLinks.get('corosync0'));
    // A running cluster with one link is shown as it is; the checks name the missing one.
    if (config.network.oneCorosyncLink) {
      // no corosync1
    } else if (sharing.has('corosync1')) follow('corosync1');
    else if (placed?.corosync1) roleLinks.set('corosync1', placed.corosync1);
    else if (other) roleLinks.set('corosync1', other);
    else {
      roleLinks.set('corosync1', candidates[0]!);
      notes.push(t.corosyncSharedPath);
    }
  }

  // --- 6. Interfaces, tagging and MTU ----------------------------------------------------
  const assignments: RoleAssignment[] = [];
  const merged: NetworkPlan['merged'] = [];
  const linkRoles = new Map<Link, TrafficRole[]>();
  for (const role of ROLE_PRIORITY) {
    const l = roleLinks.get(role);
    if (l && l !== 'mesh') linkRoles.set(l, [...(linkRoles.get(l) ?? []), role]);
  }

  for (const link of links) {
    const here = linkRoles.get(link) ?? [];
    // Networks before the traffic that uses them; the second Corosync link is left out when it
    // comes to the same network as the first.
    const turn = (r: TrafficRole) => (r === 'corosync1' ? 2 : sharing.has(r) ? 1 : 0);
    const roles = [...here].sort((a, b) => turn(a) - turn(b));
    const base = link.bridge ?? link.name;
    const carriesVm = link === frontend;
    const dedicated = roles.filter((r) => !sharing.has(r)).length === 1 && !carriesVm;
    const taken = new Map<string, TrafficRole>();

    // MTU: jumbo frames for links carrying storage-class traffic, unless untagged management shares them.
    const storageHere = roles.some(
      (r) =>
        sharing.get(r) !== 'management' &&
        (STORAGE_CLASS.has(r) || (r === 'migration' && storage.primary === 'zfs-replication')),
    );
    let mgmtUntaggedHere = false;

    for (const role of roles) {
      const target = sharing.get(role);
      const network = target && assignments.find((a) => a.role === target);
      if (network) {
        const owner = network.sharesAddressWith ?? network.role;
        if (role === 'corosync1' && owner === effectiveOwner(assignments, 'corosync0')) {
          notes.push(t.corosyncLink1Omitted);
          continue;
        }
        assignments.push({ ...network, role, sharesAddressWith: owner });
        continue;
      }
      const wantTag = vlans[role].id;
      let tag: number | null;
      if (link.native !== undefined && vlanCapable) tag = wantTag === link.native ? null : wantTag;
      else if (role === 'management') tag = vlanCapable ? wantTag : null;
      else if (dedicated) tag = null;
      else tag = vlanCapable ? wantTag : null;
      if (role === 'management' && tag === null) mgmtUntaggedHere = true;

      const key = tag === null ? 'untagged' : String(tag);
      const owner = taken.get(key);
      if (owner) {
        merged.push({ role, into: owner, vlan: tag });
        if (role === 'corosync1' && owner === effectiveOwner(assignments, 'corosync0')) {
          const i = notes.indexOf(t.corosyncSharedPath);
          if (i >= 0) notes.splice(i, 1);
          notes.push(t.corosyncLink1Omitted);
          continue;
        }
        assignments.push({
          role,
          link: link.name,
          iface: tag === null ? base : `${base}.${tag}`,
          vlan: tag,
          subnet: vlans[owner].subnet,
          hostAddressed: true,
          sharesAddressWith: owner,
          mtu: 1500,
        });
        continue;
      }
      taken.set(key, role);
      assignments.push({
        role,
        link: link.name,
        iface: tag === null ? base : `${base}.${tag}`,
        vlan: tag,
        subnet: vlans[role].subnet,
        hostAddressed: true,
        mtu: 1500,
      });
      if (tag !== null && link.bridge) {
        const br = bridges.find((b) => b.name === link.bridge)!;
        br.vlanAware = true;
      }
    }

    if (jumboInEffect(config) && storageHere) {
      if (mgmtUntaggedHere) {
        notes.push(t.jumboNotSet(link.name));
      } else {
        link.mtu = 9000;
        if (link.bridge) bridges.find((b) => b.name === link.bridge)!.mtu = 9000;
        for (const a of assignments) {
          if (
            a.link === link.name &&
            (STORAGE_CLASS.has(a.role) || a.role === 'migration') &&
            sharing.get(a.role) !== 'management'
          )
            a.mtu = 9000;
        }
      }
    }
  }

  for (const l of links)
    if (
      l.purposes.includes('bridge') &&
      (l.native === undefined || l.plain) &&
      !assignments.some((a) => a.link === l.name && a.vlan === null)
    )
      l.open = true;

  // Mesh-carried roles.
  if (mesh) {
    for (const role of storageRoles) {
      if (roleLinks.get(role) !== 'mesh') continue;
      const owner = role === mesh.role ? undefined : mesh.role;
      assignments.push({
        role,
        link: 'mesh',
        iface: meshIface(mesh),
        vlan: null,
        subnet: vlans[owner ?? role].subnet,
        hostAddressed: true,
        sharesAddressWith: owner,
        mtu: mesh.mtu,
        note: t.fullMesh(mesh.ports.join(', ')),
      });
    }
  }

  // VM traffic. With SDN the VNets say which networks there are, not the IP plan: tagged on the
  // VM bridge in a VLAN zone, else carried by the host's own network (tunnels or routing).
  if (network.stack === 'sdn') {
    const { zoneType, vnets } = network.sdn;
    const mgmt = assignments.find((a) => a.role === 'management');
    const overlay = usesVni(zoneType);
    const carrier = zoneType === 'vlan' ? fe?.name : (mgmt?.link ?? fe?.name);
    if (carrier)
      for (const v of vnets)
        assignments.push({
          role: 'vm',
          link: carrier,
          iface: v.id,
          vlan: zoneType === 'vlan' ? v.tag : null,
          vnet: v.id,
          ...(overlay ? { vni: v.tag } : {}),
          subnet: v.subnet,
          hostAddressed: false,
          mtu: overlay ? (mgmt?.mtu ?? 1500) - VXLAN_OVERHEAD : 1500,
        });
  } else if (fe) {
    const br = bridges[0]!;
    const guests = guestNetwork(config);
    assignments.push({
      role: 'vm',
      link: fe.name,
      iface: br.name,
      vlan: br.vlanAware ? guests.id : null,
      subnet: guests.subnet,
      hostAddressed: false,
      // Guest NICs default to MTU 1500 even on a jumbo bridge (set mtu=1 on a VM NIC to inherit).
      mtu: 1500,
      note: br.vlanAware ? t.vlanPerGuestNic : t.untaggedGuest,
    });
  }

  // Ceph cluster network falls back to the public network.
  if (ceph && !roleLinks.has('cephCluster')) {
    notes.push(t.cephSingleNetwork);
  }
  if (d.hasBackup && !d.onlyStorage) {
    notes.push(t.backupOnManagement);
  }
  if (
    storages.some((p) => p.kind === 'shared-block' && p.blockProtocol === 'iscsi' && p.paths >= 2)
  ) {
    const linkOf = (role: TrafficRole) => assignments.find((a) => a.role === role)?.link;
    const apart = twoStorageNetworks(config) && linkOf('storage') !== linkOf('storage2');
    notes.push(apart ? t.iscsiTwoNetworks : t.iscsiMultipath);
  }
  if (network.stack === 'sdn') {
    notes.push(t.sdnPhysicalLayer);
  }

  // Networks with a job of their own, on their link or on the bridge of the guests.
  const nets: PlanNet[] = [];
  for (const n of vlanCapable ? (network.serverNets ?? []) : []) {
    const at = links.find((l) => l.nets?.includes(n.id)) ?? fe;
    if (!at) continue;
    const iface = `${at.bridge ?? at.name}.${n.vlan}`;
    // Twice the same interface would break the file: `network.subnets` says it.
    if (assignments.some((a) => a.iface === iface) || nets.some((x) => x.iface === iface)) continue;
    nets.push({ id: n.id, name: n.name, vlan: n.vlan, subnet: n.subnet, link: at.name, iface });
  }

  assignments.sort((a, b) => ROLE_ORDER.indexOf(a.role) - ROLE_ORDER.indexOf(b.role));
  return { nics, links, bridges, assignments, nets, mesh, merged, notes, derived: d };
}

/** Why a manual port layout does not add up (see the `network.port-layout` rule). */
export type PortLayoutProblem =
  | { code: 'missingPorts'; count: number }
  | { code: 'noFrontend' }
  | { code: 'mixedSpeeds'; link: string }
  | { code: 'meshPorts'; expected: number; got: number }
  | { code: 'lacpUnsupported'; links: string[]; apart: boolean };

/** Problems of the manual port layout; empty when the layout is automatic or consistent. */
export function portLayoutProblems(
  config: ProjectConfig,
  plan: NetworkPlan = planNetwork(config),
): PortLayoutProblem[] {
  const layout = config.network.portLayout;
  if (!layout) return [];
  const d = plan.derived;
  const refs = new Set(plan.nics.map((n) => n.ref));
  const problems: PortLayoutProblem[] = [];
  const missing = layout.flatMap((l) => l.ports).filter((r) => !refs.has(r)).length;
  if (missing) problems.push({ code: 'missingPorts', count: missing });
  const live = layout.filter((l) => l.ports.some((r) => refs.has(r)));
  if (!live.some((l) => !(l.mesh && d.isFullMesh) && l.roles.includes('frontend'))) {
    problems.push({ code: 'noFrontend' });
  }
  for (const link of plan.links) {
    if (link.kind === 'bond' && new Set(link.members.map((m) => m.gbps)).size > 1)
      problems.push({ code: 'mixedSpeeds', link: link.name });
  }
  if (d.isFullMesh) {
    const got = live
      .filter((l) => l.mesh)
      .flatMap((l) => l.ports)
      .filter((r) => refs.has(r)).length;
    if (got !== d.nodeCount - 1)
      problems.push({ code: 'meshPorts', expected: d.nodeCount - 1, got });
  }
  // A bundle needs switches that can do LACP, and over two of them such that act as one.
  const on = (l: Link) => [...new Set(bondSwitches(config, l.members.map((m) => ({ ref: m.ref, speed: m.speed })), config.cluster.nodeCount === 1 ? 1 : undefined))]; // prettier-ignore
  const lacp = plan.links.filter((l) => l.bondMode === '802.3ad' && !lacpAcross(config, on(l)));
  if (lacp.length > 0)
    problems.push({ code: 'lacpUnsupported', links: lacp.map((l) => l.name), apart: lacp.every((l) => on(l).every((i) => canLacp(config, i))) }); // prettier-ignore
  return problems;
}

type NoteTexts = (typeof MESSAGES)['en']['engine']['network']['notes'];

interface LayoutContext {
  /** The others have no Ceph network of its own for the copies. */
  alone: boolean;
  config: ProjectConfig;
  d: Derived;
  nics: PlanNic[];
  storageRoles: TrafficRole[];
  /** Traffic that uses the network of another one. */
  shared: ReadonlyMap<TrafficRole, TrafficRole>;
  bondMode: BondMode;
  notes: string[];
  t: NoteTexts;
  /** The plan is that of one server. */
  node: number | undefined;
}

interface Layout {
  mesh?: MeshPlan;
  links: Link[];
  frontend?: Link;
  storageLink?: Link;
  /** The port of the second path to a SAN. */
  storageLink2?: Link | undefined;
  cephClusterLink?: Link;
  /** Link holding the management address (the frontend link when there is no other). */
  mgmtLink?: Link;
  /** The link the user chose for a network; only in a layout of the user's own. */
  placed?: Partial<Record<TrafficRole, Link>>;
}

/** A Corosync link with a network of its own. */
const corosyncNeedsPort = ({ config, shared }: LayoutContext) =>
  !shared.has('corosync0') || (!shared.has('corosync1') && !config.network.oneCorosyncLink);

/** The network the guests are in without SDN: that of the plan, or the servers' own. */
export function guestNetwork(config: ProjectConfig): Vlan {
  const { uses, vlans } = config.network.addressing;
  return uses?.vm === 'management' ? vlans.management : vlans.vm;
}

/**
 * Whose network each kind of traffic uses instead of one of its own, as far as that works in this
 * plan: one that is not there, or that has none itself, does not count.
 */
export function sharedNetworks(
  config: ProjectConfig,
  d: Derived,
  storageRoles: readonly TrafficRole[],
): Map<TrafficRole, TrafficRole> {
  const { uses = {} } = config.network.addressing;
  const out = new Map<TrafficRole, TrafficRole>();
  const mesh = d.isFullMesh ? meshRoleOf(config) : null;
  for (const [role, owner] of Object.entries(uses) as [TrafficRole, TrafficRole][]) {
    if (role === 'management' || role === 'vm' || role === owner || role === mesh) continue;
    if (uses[owner] || (owner !== 'management' && !storageRoles.includes(owner))) continue;
    // Corosync does not run over the cables between the servers.
    if (owner === mesh && !storageRoles.includes(role)) continue;
    if (role === 'cephCluster' && owner !== 'cephPublic') continue;
    out.set(role, owner);
  }
  // On a running cluster, one VLAN with one subnet is one network. A server has one address in it,
  // on one port: a second port with the same address would cut it off.
  if (config.meta.running) {
    const { vlans } = config.network.addressing;
    const own = networkCidr(vlans.management.subnet);
    for (const role of storageRoles)
      if (
        role !== mesh &&
        !out.has(role) &&
        !uses[role] &&
        vlans[role].id === vlans.management.id &&
        networkCidr(vlans[role].subnet) === own
      )
        // prettier-ignore
        out.set(role, 'management');
  }
  return out;
}

/** Role that the mesh addresses come from. */
const meshRoleOf = (config: ProjectConfig): TrafficRole =>
  config.storage.primary === 'ceph' ? 'cephPublic' : 'migration';

/** The network a role of a port stands for. */
export const NETWORK_OF: Record<PortRole, TrafficRole> = {
  ...({ frontend: 'vm', management: 'management', storage: 'storage' } as const),
  ...({ cephPublic: 'cephPublic', cephCluster: 'cephCluster', migration: 'migration' } as const),
  ...({ corosync: 'corosync0', corosync1: 'corosync1', storage2: 'storage2' } as const),
};

/** What a link is there for: a network placed by itself only counts when nothing else does. */
function purposesOf(roles: readonly PortRole[]): LinkPurpose[] {
  const main = roles.filter(
    (r) => r !== 'cephPublic' && r !== 'migration' && r !== 'corosync1' && r !== 'storage2',
  );
  if (main.length > 0) return [...new Set(main)];
  if (roles.some((r) => r === 'cephPublic' || r === 'migration' || r === 'storage2'))
    return ['storage'];
  return roles.length > 0 ? ['corosync'] : [];
}

/** Automatic allocation (PLAN.md §7.2), steps 1–4 of the strategy described above. */
function autoLayout(ctx: LayoutContext): Layout {
  const { config, d, nics, storageRoles, shared, bondMode, notes, t } = ctx;
  const { storage } = config;
  let pool = [...nics];

  // --- 1. Full mesh -----------------------------------------------------------------
  let mesh: MeshPlan | undefined;
  if (d.isFullMesh) {
    const meshPorts = d.nodeCount - 1;
    if (pool.length >= meshPorts + 1) {
      const ports = pool.slice(-meshPorts);
      pool = pool.slice(0, -meshPorts);
      mesh = buildMesh(config, ports, meshRoleOf(config), ctx.node);
    } else {
      notes.push(t.meshTooFewNics(meshPorts, pool.length));
    }
  }

  // --- 2. Dedicated Corosync NIC ----------------------------------------------------
  let corosyncNic: PlanNic | undefined;
  if (d.isCluster && pool.length >= 3 && corosyncNeedsPort(ctx)) {
    const slowest = pool[0]!;
    const fastest = pool.at(-1)!;
    if (slowest.gbps < fastest.gbps || pool.length % 2 === 1) {
      corosyncNic = slowest;
      pool = pool.slice(1);
    }
  }

  // --- 3. Pair NICs into links ------------------------------------------------------
  const rawLinks: Omit<Link, 'name'>[] = [];
  const bySpeed = new Map<number, PlanNic[]>();
  for (const nic of pool) bySpeed.set(nic.gbps, [...(bySpeed.get(nic.gbps) ?? []), nic]);
  for (const [gbps, group] of bySpeed) {
    for (let i = 0; i < group.length; i += 2) {
      const members = group.slice(i, i + 2);
      rawLinks.push({
        kind: members.length === 2 ? 'bond' : 'nic',
        members,
        gbps,
        bondMode: members.length === 2 ? bondMode : undefined,
        purposes: [],
        mtu: 1500,
      });
    }
  }
  // Fastest first; among equals, bonds before single NICs.
  rawLinks.sort((a, b) => b.gbps - a.gbps || b.members.length - a.members.length);

  // --- 4. Purposes -------------------------------------------------------------------
  // RoCE runs on RDMA-capable ports only, so the storage link is one of those.
  const roce = planStorages(config).some(
    (p) => p.kind === 'shared-block' && p.blockProtocol === 'nvme-roce',
  );
  const rdma = (l: Omit<Link, 'name'>) => l.members.every((m) => m.rdma);
  // The VMs leave the only RDMA link to the storage when another one serves them as well:
  // as redundant, and 10 GbE or faster.
  const rdmaLinks = roce ? rawLinks.filter(rdma) : [];
  /** More than moving guests now and then. */
  const heavy =
    storageRoles.some((r) => r !== 'migration' && shared.get(r) !== 'management') ||
    (storage.primary === 'zfs-replication' &&
      d.isCluster &&
      shared.get('migration') !== 'management');
  const needsStorageLink =
    heavy ||
    // Without it, the guests are moved on ports of their own as well when there are some.
    (config.network.storageFirst === true &&
      storageRoles.includes('migration') &&
      shared.get('migration') !== 'management');
  const frontend =
    (rdmaLinks.length === 1
      ? rawLinks.find(
          (l) => !rdma(l) && l.gbps >= 10 && l.members.length >= rdmaLinks[0]!.members.length,
        )
      : undefined) ??
    // Heavy storage traffic gets the fastest ports, as long as what is left does for the guests.
    (config.network.storageFirst && !roce && heavy && !mesh
      ? rawLinks.find(
          (l) =>
            l.gbps < rawLinks[0]!.gbps &&
            l.gbps >= 10 &&
            l.members.length >= rawLinks[0]!.members.length,
        )
      : undefined) ??
    rawLinks[0];
  const spare = () => rawLinks.filter((l) => l.purposes.length === 0);
  if (frontend) frontend.purposes.push('frontend');
  // A link of its own is no gain when it gives up redundancy: a single port next to a bond
  // only serves the storage when the project asks for a dedicated storage network.
  const worthIt = (l: Omit<Link, 'name'>) =>
    l.members.length >= (frontend?.members.length ?? 1) || dedicatedStorageInEffect(config);

  let storageLink: Omit<Link, 'name'> | undefined;
  if (frontend && !mesh && needsStorageLink) {
    storageLink = spare().find((l) =>
      rdmaLinks.length
        ? rdma(l) && (worthIt(l) || !rdma(frontend))
        : worthIt(l) && l.gbps >= Math.min(10, frontend.gbps),
    );
    if (storageLink) storageLink.purposes.push('storage');
  }

  let cephClusterLink: Omit<Link, 'name'> | undefined;
  if (hasCeph(config) && !mesh && storageLink && !shared.has('cephCluster') && !ctx.alone) {
    cephClusterLink = spare().find(
      (l) => l.gbps >= 10 && l.members.length >= storageLink!.members.length,
    );
    if (cephClusterLink) cephClusterLink.purposes.push('cephCluster');
  }

  // A SAN with two paths: each on a port of its own instead of both in one bond. Ceph or a NAS on
  // the same ports needs the bond, as it has no second path.
  let storageLink2: Omit<Link, 'name'> | undefined;
  const sanAlone = !hasCeph(config) && planStorages(config).filter(onEthernet).every((p) => p.kind === 'shared-block'); // prettier-ignore
  if (storageLink?.members.length === 2 && sanAlone && twoStorageNetworks(config)) {
    const [first, second] = storageLink.members.map((nic): Omit<Link, 'name'> => ({
      ...{ kind: 'nic', members: [nic], gbps: nic.gbps, bondMode: undefined },
      ...{ purposes: ['storage'], mtu: 1500 },
    }));
    rawLinks.splice(rawLinks.indexOf(storageLink), 1, first!, second!);
    [storageLink, storageLink2] = [first, second];
  }

  const spares = spare();
  const mgmtLink = spares.length > 0 ? spares[spares.length - 1] : frontend;
  if (mgmtLink && mgmtLink !== frontend) mgmtLink.purposes.push('management');

  // Name links: bonds bond0.., single NICs keep their NIC name.
  let bondIndex = 0;
  const links: Link[] = rawLinks.map((l) => {
    const link = l as Link;
    link.name = l.kind === 'bond' ? `bond${bondIndex++}` : l.members[0]!.name;
    return link;
  });
  if (corosyncNic) {
    links.push({
      name: corosyncNic.name,
      kind: 'nic',
      members: [corosyncNic],
      gbps: corosyncNic.gbps,
      purposes: ['corosync'],
      mtu: 1500,
    });
  }
  return {
    mesh,
    links,
    frontend: frontend as Link | undefined,
    storageLink: storageLink as Link | undefined,
    storageLink2: storageLink2 as Link | undefined,
    cephClusterLink: cephClusterLink as Link | undefined,
    mgmtLink: mgmtLink as Link | undefined,
  };
}

/**
 * The user's own assignment (`network.portLayout`). Ports that no longer exist are skipped,
 * ports in no link stay unused; roles the project has no traffic for are dropped.
 * portLayoutProblems() reports what does not add up.
 */
function manualLayout(ctx: LayoutContext, layout: PortLink[]): Layout {
  const { config, d, nics, storageRoles, shared, bondMode } = ctx;
  const byRef = new Map(nics.map((n) => [n.ref, n]));
  const taken = new Set<string>();
  const portsOf = (link: PortLink) =>
    link.ports.flatMap((ref) => {
      const nic = byRef.get(ref);
      if (!nic || taken.has(ref)) return [];
      taken.add(ref);
      return [nic];
    });
  const relevant = (role: PortRole) =>
    role === 'storage'
      ? storageRoles.some((r) => !shared.has(r))
      : role === 'cephCluster'
        ? hasCeph(config) && !shared.has('cephCluster')
        : role === 'corosync'
          ? d.isCluster && corosyncNeedsPort(ctx)
          : role === 'corosync1'
            ? d.isCluster && !shared.has(role) && !config.network.oneCorosyncLink
            : role === 'cephPublic' || role === 'migration' || role === 'storage2'
              ? storageRoles.includes(role) && !shared.has(role)
              : true;
  const placed: Partial<Record<TrafficRole, Link>> = {};

  let mesh: MeshPlan | undefined;
  const meshPorts: PlanNic[] = [];
  const links: Link[] = [];
  let bondIndex = 0;
  const onPort = new Set((config.network.bridges ?? []).map((b) => b.name));
  for (const def of layout) {
    const members = portsOf(def);
    if (members.length === 0) continue;
    if (def.mesh && d.isFullMesh) {
      meshPorts.push(...members);
      continue;
    }
    const bond = members.length > 1;
    const roles = def.mesh ? [] : def.roles.filter(relevant);
    const link: Link = {
      name: bond ? `bond${bondIndex++}` : members[0]!.name,
      kind: bond ? 'bond' : 'nic',
      members,
      gbps: Math.min(...members.map((m) => m.gbps)),
      bondMode: bond ? (def.bondMode ?? bondMode) : undefined,
      purposes: purposesOf(roles),
      mtu: 1500,
    };
    if (def.native !== undefined) link.native = def.native;
    if (def.plain) link.plain = true;
    if (def.vlans?.length) link.vlans = def.vlans;
    if (def.nets?.length) {
      link.nets = def.nets;
      if (config.network.serverNets?.some((n) => def.nets!.includes(n.id)))
        link.purposes.push('server');
    }
    // Another bridge than the main one, which has its own place.
    if (def.bridge && !roles.includes('frontend') && onPort.has(def.bridge)) {
      link.bridge = def.bridge;
      link.purposes.push('bridge');
      onPort.delete(def.bridge);
    }
    if (def.to && members.length === 1 && link.bridge) link.to = def.to;
    links.push(link);
    for (const r of roles) placed[NETWORK_OF[r]] ??= link;
  }
  if (meshPorts.length === d.nodeCount - 1 && d.isFullMesh) {
    mesh = buildMesh(config, meshPorts, meshRoleOf(config), ctx.node);
  } else {
    // Wrong number of mesh ports: they carry nothing (reported by portLayoutProblems).
    for (const nic of meshPorts) {
      links.push({
        name: nic.name,
        kind: 'nic',
        members: [nic],
        gbps: nic.gbps,
        purposes: [],
        mtu: 1500,
      });
    }
  }
  for (const nic of nics) {
    if (!taken.has(nic.ref)) {
      links.push({
        name: nic.name,
        kind: 'nic',
        members: [nic],
        gbps: nic.gbps,
        purposes: [],
        mtu: 1500,
      });
    }
  }

  const withPurpose = (p: LinkPurpose) => links.find((l) => l.purposes.includes(p));
  // Without a VM bridge the plan still needs one: use the fastest link carrying anything.
  let frontend = withPurpose('frontend');
  if (!frontend) {
    frontend = [...links]
      .filter((l) => l.purposes.length > 0)
      .concat(links)
      .sort((a, b) => b.gbps - a.gbps)[0];
    frontend?.purposes.unshift('frontend');
  }
  // A network of the storage that nobody placed goes along with the others.
  const storageLink = mesh ? undefined : (placed.storage ?? placed.cephPublic ?? placed.migration);
  return {
    placed,
    mesh,
    links,
    frontend,
    storageLink,
    cephClusterLink: mesh ? undefined : withPurpose('cephCluster'),
    mgmtLink: withPurpose('management') ?? frontend,
  };
}

const ROLE_ORDER: TrafficRole[] = [
  'management',
  'corosync0',
  'corosync1',
  'vm',
  'storage',
  'storage2',
  'cephPublic',
  'cephCluster',
  'migration',
  'backup',
];

/** The role whose address `role` actually uses (itself, or the role it shares with). */
function effectiveOwner(assignments: RoleAssignment[], role: TrafficRole): TrafficRole | undefined {
  const a = assignments.find((x) => x.role === role);
  return a ? (a.sharesAddressWith ?? a.role) : undefined;
}

/** In place of a port that a server does not have. */
export const NO_PORT = '–';

function buildMesh(
  config: ProjectConfig,
  ports: PlanNic[],
  role: TrafficRole,
  /** The plan is that of one server: then nobody asks for the ports of the others. */
  own: number | undefined,
): MeshPlan {
  const n = config.cluster.nodeCount;
  // Node i's k-th port connects to the k-th other node in ascending order.
  const peers = Array.from({ length: n }, (_, i) =>
    Array.from({ length: n }, (_, j) => j + 1).filter((j) => j !== i + 1),
  );
  // Cables connect physical ports, so each end uses that node's own interface name.
  const portName = (node: number, k: number) => {
    // A server with other ports has other ones for the mesh too, or none left.
    if (own === undefined && config.network.nodePorts?.[String(node)])
      return planNetwork(config, node).mesh?.ports[k] ?? NO_PORT;
    const slot = ports[k]!.slot;
    return (namedNics(config, node).find((x) => x.slot === slot) ?? ports[k]!).name;
  };
  const cabling: MeshCable[] = [];
  for (let a = 1; a <= n; a++) {
    for (let b = a + 1; b <= n; b++) {
      cabling.push({
        a: { node: a, port: portName(a, peers[a - 1]!.indexOf(b)) },
        b: { node: b, port: portName(b, peers[b - 1]!.indexOf(a)) },
      });
    }
  }
  return {
    mode: config.storage.meshMode,
    ports: ports.map((p) => p.name),
    role,
    subnet: config.network.addressing.vlans[role].subnet,
    mtu: jumboInEffect(config) ? 9000 : 1500,
    cabling,
    peers,
  };
}

export function meshIface(mesh: MeshPlan): string {
  switch (mesh.mode) {
    case 'frr-openfabric':
      return 'lo (FRR)';
    case 'frr-ospf':
      return mesh.ports.join(' + ');
    case 'routed-simple':
      return mesh.ports.join(' + ');
    case 'broadcast-bond':
      return 'bond-mesh';
  }
}

// ---------------------------------------------------------------------------------------
// Presentation helpers shared by the matrix, Markdown export and tests
// ---------------------------------------------------------------------------------------

export function describeLink(link: Link, locale: Locale = 'en'): string {
  const m = MESSAGES[locale];
  const t = m.engine.network.link;
  const speed = m.common.num(NIC_SPEED_LABEL[link.members[0]!.speed]);
  if (link.kind === 'nic') return t.nic(link.name, speed);
  return t.bond(link.name, link.members.map((x) => x.name).join(' + '), speed, link.bondMode ?? '');
}

export function roleLabel(role: TrafficRole, locale: Locale = 'en'): string {
  return MESSAGES[locale].common.labels.trafficRole[role];
}

/**
 * The plan with node `node`'s own interface names (same layout as `base`) or its own ports.
 * Returns `base` when the node uses the default names.
 */
export function planForNode(config: ProjectConfig, node: number, base: NetworkPlan): NetworkPlan {
  if (config.network.nodePorts?.[String(node)]) return planNetwork(config, node);
  const own = nodeNicNames(config, node);
  if (own?.some((g) => g.some((name) => name !== ''))) return planNetwork(config, node);
  if (!config.network.nodeSwitches?.[String(node)]) return base;
  // Its cables go elsewhere: another plan only where its bonds cannot work like the others then.
  const mine = planNetwork(config, node);
  return mine.links.every((l, i) => l.bondMode === base.links[i]?.bondMode) ? base : mine;
}

/** The two ports of each cable of the mesh, those of the server itself; null = it has none left. */
export function meshEnds(
  config: ProjectConfig,
  plan: NetworkPlan,
): { a: PlanNic | null; b: PlanNic | null }[] {
  const nicOf = ({ node, port }: MeshCable['a']) =>
    planForNode(config, node, plan).nics.find((n) => n.name === port) ?? null;
  return (plan.mesh?.cabling ?? []).map((c) => ({ a: nicOf(c.a), b: nicOf(c.b) }));
}

/** Whether the two storage networks have ports of their own; a bond of both is one way. */
export const pathsApart = ({ assignments }: Pick<NetworkPlan, 'assignments'>): boolean => {
  const [one, two] = (['storage', 'storage2'] as const).map((r) => assignments.find((a) => a.role === r)?.link); // prettier-ignore
  return two === undefined || one !== two;
};
