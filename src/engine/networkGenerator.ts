import { NIC_SPEED_GBPS, NIC_SPEED_LABEL, derive, type Derived } from '../model/derive.ts';
import { TRAFFIC_ROLE_LABEL } from '../model/labels.ts';
import { namedNics, nodeNicNames, nodesWithOwnNicNames } from '../model/nicNames.ts';
import type { MeshMode, NicSpeed, ProjectConfig, TrafficRole } from '../model/schema.ts';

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
 *     else shares the frontend link via VLAN.
 *     Ceph cluster network → a further spare fast link, if any.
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
  speed: NicSpeed;
  gbps: number;
}

export type LinkPurpose =
  'frontend' | 'storage' | 'cephCluster' | 'management' | 'corosync' | 'unused';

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
  mtu: number;
}

export interface Bridge {
  name: string;
  port: string;
  vlanAware: boolean;
  mtu: number;
}

export interface RoleAssignment {
  role: TrafficRole;
  /** Physical carrier (`bond1`, `nic0`) or `mesh`. */
  link: string;
  /** Interface holding the host address: `vmbr0`, `vmbr0.20`, `bond1`, `lo`… */
  iface: string;
  /** VLAN tag on the wire; null = untagged. For VM traffic: the default VM VLAN. */
  vlan: number | null;
  subnet: string;
  /** False for VM traffic (the host has no address in guest networks). */
  hostAddressed: boolean;
  /** Set when this role reuses the address of another role on the same link. */
  sharesAddressWith?: TrafficRole;
  mtu: number;
  note?: string;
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
  mesh?: MeshPlan;
  /** Things the user should know about this layout (fallbacks, limitations). */
  notes: string[];
  derived: Derived;
}

const ROLE_PRIORITY: TrafficRole[] = [
  'management',
  'storage',
  'cephPublic',
  'cephCluster',
  'migration',
  'backup',
  'corosync0',
  'corosync1',
];

const STORAGE_CLASS: ReadonlySet<TrafficRole> = new Set(['storage', 'cephPublic', 'cephCluster']);

/**
 * Plans the network. All nodes share one layout; `node` (1-based) only changes the
 * interface names to that node's own names (see `planForNode`).
 */
export function planNetwork(config: ProjectConfig, node?: number): NetworkPlan {
  const d = derive(config);
  const { network, storage } = config;
  const vlans = network.addressing.vlans;
  const vlanCapable = network.switch.vlan8021q;
  const notes: string[] = [];

  // --- NIC inventory, slowest first -----------------------------------------------
  const nics: PlanNic[] = namedNics(config, node).map((n) => ({
    name: n.name,
    slot: n.slot,
    speed: n.speed,
    gbps: NIC_SPEED_GBPS[n.speed],
  }));
  let pool = [...nics];

  // --- Which traffic exists? --------------------------------------------------------
  const ethernetSharedStorage =
    storage.primary === 'shared-file' ||
    (storage.primary === 'shared-block' && storage.sharedBlockProtocol === 'iscsi');
  const storageRoles: TrafficRole[] = [];
  if (storage.primary === 'ceph') storageRoles.push('cephPublic');
  if (ethernetSharedStorage) storageRoles.push('storage');
  if (d.isCluster) storageRoles.push('migration');
  if (storage.primary === 'shared-block' && storage.sharedBlockProtocol === 'fc') {
    notes.push(
      'Fibre Channel storage runs over the FC fabric (HBAs), not over these Ethernet NICs.',
    );
  }

  // --- 1. Full mesh -----------------------------------------------------------------
  let mesh: MeshPlan | undefined;
  if (d.isFullMesh) {
    const meshPorts = d.nodeCount - 1;
    if (pool.length >= meshPorts + 1) {
      const ports = pool.slice(-meshPorts);
      pool = pool.slice(0, -meshPorts);
      const meshRole: TrafficRole = storage.primary === 'ceph' ? 'cephPublic' : 'migration';
      mesh = buildMesh(config, ports, meshRole);
      if (storage.primary === 'shared-block' || storage.primary === 'shared-file') {
        notes.push(
          'The mesh only connects the nodes with each other; SAN/NAS traffic still needs a switched network.',
        );
      }
    } else {
      notes.push(
        `A full mesh needs ${meshPorts} ports per node plus at least one for management — only ${pool.length} NICs are available, so a switched layout is generated instead.`,
      );
    }
  }

  // --- 2. Dedicated Corosync NIC ----------------------------------------------------
  let corosyncNic: PlanNic | undefined;
  if (d.isCluster && pool.length >= 3) {
    const slowest = pool[0]!;
    const fastest = pool.at(-1)!;
    if (slowest.gbps < fastest.gbps || pool.length % 2 === 1) {
      corosyncNic = slowest;
      pool = pool.slice(1);
    }
  }

  // --- 3. Pair NICs into links ------------------------------------------------------
  const bondMode: BondMode = network.switch.lacp8023ad ? '802.3ad' : 'active-backup';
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
  const frontend = rawLinks[0];
  const spare = () => rawLinks.filter((l) => l.purposes.length === 0);
  if (frontend) frontend.purposes.push('frontend');

  const needsStorageLink =
    storageRoles.some((r) => r !== 'migration') ||
    (storage.primary === 'zfs-replication' && d.isCluster);
  let storageLink: Omit<Link, 'name'> | undefined;
  if (frontend && !mesh && needsStorageLink) {
    storageLink = spare().find((l) => l.gbps >= Math.min(10, frontend.gbps));
    if (storageLink) storageLink.purposes.push('storage');
  }

  let cephClusterLink: Omit<Link, 'name'> | undefined;
  if (storage.primary === 'ceph' && !mesh && storageLink) {
    cephClusterLink = spare().find((l) => l.gbps >= 10);
    if (cephClusterLink) cephClusterLink.purposes.push('cephCluster');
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
  for (const l of links) if (l.purposes.length === 0) l.purposes.push('unused');
  const unused = links.filter((l) => l.purposes.includes('unused'));
  if (unused.length > 0) {
    notes.push(
      `${unused.map((l) => l.name).join(', ')} ${unused.length === 1 ? 'is' : 'are'} not assigned any traffic — spare capacity, e.g. for a dedicated backup network.`,
    );
  }

  // Bridge on the frontend link.
  const bridges: Bridge[] = [];
  if (frontend) {
    (frontend as Link).bridge = 'vmbr0';
    bridges.push({
      name: 'vmbr0',
      port: (frontend as Link).name,
      vlanAware: vlanCapable && config.backup.features.vlanAwareBridges,
      mtu: 1500,
    });
  }

  // --- 5. Role → link mapping --------------------------------------------------------
  const roleLinks = new Map<TrafficRole, Link | 'mesh'>();
  const fe = frontend as Link | undefined;
  if (fe) roleLinks.set('management', mgmtLink as Link);
  for (const role of storageRoles) {
    if (mesh && (role === mesh.role || role === 'migration' || role === 'cephPublic'))
      roleLinks.set(role, 'mesh');
    else if (storageLink) roleLinks.set(role, storageLink as Link);
    else if (fe) roleLinks.set(role, fe);
  }
  if (storage.primary === 'ceph' && cephClusterLink)
    roleLinks.set('cephCluster', cephClusterLink as Link);

  if (d.isCluster && fe) {
    const candidates: Link[] = [];
    const add = (l: Link | undefined) => l && !candidates.includes(l) && candidates.push(l);
    add(links.find((l) => l.purposes.includes('corosync')));
    add(mgmtLink as Link);
    add(fe);
    add(storageLink as Link | undefined);
    links.forEach(add);
    roleLinks.set('corosync0', candidates[0]!);
    if (candidates.length >= 2) roleLinks.set('corosync1', candidates[1]!);
    else {
      roleLinks.set('corosync1', candidates[0]!);
      notes.push(
        'Both Corosync links share one physical path; a second NIC or bond would give real link redundancy.',
      );
    }
  }

  // --- 6. Interfaces, tagging and MTU ----------------------------------------------------
  const assignments: RoleAssignment[] = [];
  const linkRoles = new Map<Link, TrafficRole[]>();
  for (const role of ROLE_PRIORITY) {
    const l = roleLinks.get(role);
    if (l && l !== 'mesh') linkRoles.set(l, [...(linkRoles.get(l) ?? []), role]);
  }

  for (const link of links) {
    const roles = linkRoles.get(link) ?? [];
    const base = link.bridge ?? link.name;
    const carriesVm = link.bridge !== undefined;
    const dedicated = roles.length === 1 && !carriesVm;
    const taken = new Map<string, TrafficRole>();

    // MTU: jumbo frames for links carrying storage-class traffic, unless untagged management shares them.
    const storageHere = roles.some(
      (r) => STORAGE_CLASS.has(r) || (r === 'migration' && storage.primary === 'zfs-replication'),
    );
    let mgmtUntaggedHere = false;

    for (const role of roles) {
      const wantTag = vlans[role].id;
      let tag: number | null;
      if (role === 'management') tag = vlanCapable ? wantTag : null;
      else if (dedicated) tag = null;
      else tag = vlanCapable ? wantTag : null;
      if (role === 'management' && tag === null) mgmtUntaggedHere = true;

      const key = tag === null ? 'untagged' : String(tag);
      const owner = taken.get(key);
      if (owner) {
        if (role === 'corosync1' && owner === effectiveOwner(assignments, 'corosync0')) {
          const i = notes.findIndex((n) => n.startsWith('Both Corosync links share'));
          if (i >= 0) notes.splice(i, 1);
          notes.push(
            'Corosync link1 is omitted: it would use the same address as link0. Enable 802.1Q or add a NIC.',
          );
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

    if (network.jumboFramesStorage && storageHere) {
      if (mgmtUntaggedHere) {
        notes.push(
          `Jumbo frames are not set on ${link.name}: untagged management traffic shares it. Tag management (VLAN ID) or give storage its own link to use MTU 9000.`,
        );
      } else {
        link.mtu = 9000;
        if (link.bridge) bridges.find((b) => b.name === link.bridge)!.mtu = 9000;
        for (const a of assignments) {
          if (a.link === link.name && (STORAGE_CLASS.has(a.role) || a.role === 'migration'))
            a.mtu = 9000;
        }
      }
    }
  }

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
        note: `Full mesh (${mesh.ports.join(', ')})`,
      });
    }
  }

  // VM traffic on vmbr0.
  if (fe) {
    const br = bridges[0]!;
    assignments.push({
      role: 'vm',
      link: fe.name,
      iface: 'vmbr0',
      vlan: br.vlanAware ? vlans.vm.id : null,
      subnet: vlans.vm.subnet,
      hostAddressed: false,
      // Guest NICs default to MTU 1500 even on a jumbo bridge (set mtu=1 on a VM NIC to inherit).
      mtu: 1500,
      note: br.vlanAware ? 'VLAN set per guest NIC (tag=…)' : 'Untagged guest traffic',
    });
  }

  // Ceph cluster network falls back to the public network.
  if (storage.primary === 'ceph' && !roleLinks.has('cephCluster')) {
    notes.push(
      'Ceph uses one network for public and cluster (OSD replication) traffic — fine for most clusters; a separate cluster network needs another fast link.',
    );
  }
  if (d.hasBackup) {
    notes.push(
      'Backup traffic to the backup server uses the management network unless you route it elsewhere.',
    );
  }
  if (
    storage.primary === 'shared-block' &&
    storage.sharedBlockProtocol === 'iscsi' &&
    storage.multipathPaths >= 2
  ) {
    notes.push(
      'iSCSI multipath works best with two unbonded interfaces in separate subnets (one per SAN path). Adjust the storage link accordingly if your SAN uses two fabrics.',
    );
  }
  const ownNames = nodesWithOwnNicNames(config);
  if (ownNames.length) {
    const names = ownNames.map((n) => `${network.addressing.nodeNamePrefix}${n}`).join(', ');
    notes.push(
      `${names} ${ownNames.length === 1 ? 'uses its' : 'use their'} own interface names; this overview shows the default names, the per-node configs use the real ones.`,
    );
  }
  if (network.stack === 'sdn') {
    notes.push(
      'With Proxmox SDN this file stays the physical layer (bonds, bridges, host addresses); guest networks come from the SDN zone and VNets (see Config preview).',
    );
  }

  assignments.sort((a, b) => ROLE_ORDER.indexOf(a.role) - ROLE_ORDER.indexOf(b.role));
  return { nics, links, bridges, assignments, mesh, notes, derived: d };
}

const ROLE_ORDER: TrafficRole[] = [
  'management',
  'corosync0',
  'corosync1',
  'vm',
  'storage',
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

function buildMesh(config: ProjectConfig, ports: PlanNic[], role: TrafficRole): MeshPlan {
  const n = config.cluster.nodeCount;
  // Node i's k-th port connects to the k-th other node in ascending order.
  const peers = Array.from({ length: n }, (_, i) =>
    Array.from({ length: n }, (_, j) => j + 1).filter((j) => j !== i + 1),
  );
  // Cables connect physical ports, so each end uses that node's own interface name.
  const portName = (node: number, k: number) => {
    const slot = ports[k]!.slot;
    return namedNics(config, node).find((x) => x.slot === slot)!.name;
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
    mtu: config.network.jumboFramesStorage ? 9000 : 1500,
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

export function describeLink(link: Link): string {
  const speed = NIC_SPEED_LABEL[link.members[0]!.speed];
  if (link.kind === 'nic') return `${link.name} (${speed})`;
  return `${link.name} = ${link.members.map((m) => m.name).join(' + ')} (2× ${speed}, ${link.bondMode})`;
}

export function roleLabel(role: TrafficRole): string {
  return TRAFFIC_ROLE_LABEL[role];
}

/**
 * The plan with node `node`'s own interface names (same layout as `base`). Returns `base`
 * when the node uses the default names.
 */
export function planForNode(config: ProjectConfig, node: number, base: NetworkPlan): NetworkPlan {
  const own = nodeNicNames(config, node);
  return own?.some((g) => g.some((name) => name !== '')) ? planNetwork(config, node) : base;
}
