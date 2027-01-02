// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { corosyncAlone } from './portPlan.ts';
import { hostIdOf } from '../model/serverOrder.ts';
import { hostName } from '../model/naming.ts';
import { hasCeph } from '../model/extraStorage.ts';
import { containsIp, hostIp, intToIp, ipToInt, networkCidr } from '../lib/ipv4.ts';
import { MESSAGES } from '../i18n/messages.ts';
import type { Locale } from '../i18n/types.ts';
import type { ProjectConfig, TrafficRole, VmIdRange } from '../model/schema.ts';
import {
  planForNode,
  type Bridge,
  type Link,
  type NetworkPlan,
  type RoleAssignment,
  netAddress,
} from './networkGenerator.ts';

/**
 * Renders a NetworkPlan into the files and commands an engineer applies on each node:
 * /etc/network/interfaces (ifupdown2 syntax), FRR configs for full-mesh setups,
 * /etc/hosts entries, cluster creation/join commands and datacenter.cfg settings.
 */

const INDENT = '        ';

export interface NodeInfo {
  /** 1-based node number. */
  index: number;
  hostname: string;
  fqdn: string;
  hostId: number;
  /** Addresses that do not follow `hostId` (v1.35); read them with `nodeIp`. */
  own?: Partial<Record<TrafficRole, string>>;
}

export function nodeInfo(config: ProjectConfig, index: number): NodeInfo {
  const { domain, own } = config.network.addressing;
  const hostname = hostName(config, index);
  const node = { index, hostname, fqdn: `${hostname}.${domain}`, hostId: hostIdOf(config, index) };
  const mine = own?.[String(index)];
  return mine ? { ...node, own: mine } : node;
}

/** The server's address for `role` in `subnet`: its own one there, else the counted one. */
export function nodeIp(node: NodeInfo, role: TrafficRole, subnet: string): string | null {
  const own = node.own?.[role];
  return own && containsIp(subnet, own) ? own : hostIp(subnet, node.hostId);
}

/** `nodeIp` with the prefix length of the subnet. */
export function nodeCidr(node: NodeInfo, role: TrafficRole, subnet: string): string | null {
  const ip = nodeIp(node, role, subnet);
  return ip && `${ip}/${subnet.split('/')[1]}`;
}

export function allNodes(config: ProjectConfig): NodeInfo[] {
  const n = config.cluster.deployment === 'cluster' ? config.cluster.nodeCount : 1;
  return Array.from({ length: n }, (_, i) => nodeInfo(config, i + 1));
}

/** The assignment whose address a role really uses. */
function ownerOf(plan: NetworkPlan, role: TrafficRole): RoleAssignment | undefined {
  const a = plan.assignments.find((x) => x.role === role);
  if (!a) return undefined;
  return a.sharesAddressWith ? plan.assignments.find((x) => x.role === a.sharesAddressWith) : a;
}

/** Host IP (no prefix) of `role` on `node`, following shared addresses. */
export function roleIp(plan: NetworkPlan, role: TrafficRole, node: NodeInfo): string | null {
  const a = ownerOf(plan, role);
  return a && a.hostAddressed ? nodeIp(node, a.role, a.subnet) : null;
}

/** Subnet a role effectively uses (CIDR, normalised). */
export function roleSubnet(plan: NetworkPlan, role: TrafficRole): string | null {
  const a = ownerOf(plan, role);
  return a ? networkCidr(a.subnet) : null;
}

function addressLine(
  { role, subnet }: { role: TrafficRole; subnet: string },
  node: NodeInfo,
  prefixOverride?: number,
): string {
  const cidr = nodeCidr(node, role, subnet);
  if (!cidr) return `address <host .${node.hostId} does not fit ${subnet}>`;
  return prefixOverride === undefined
    ? `address ${cidr}`
    : `address ${cidr.split('/')[0]}/${prefixOverride}`;
}

function stanza(lines: (string | false | undefined)[]): string {
  return lines.filter((l): l is string => typeof l === 'string').join('\n');
}

function roleNames(roles: TrafficRole[], locale: Locale): string {
  const labels = MESSAGES[locale].common.labels.trafficRole;
  return roles.map((r) => labels[r]).join(', ');
}

// ---------------------------------------------------------------------------------------
// /etc/network/interfaces
// ---------------------------------------------------------------------------------------

export function renderInterfaces(
  config: ProjectConfig,
  basePlan: NetworkPlan,
  node: NodeInfo,
  locale: Locale = 'en',
): string {
  const t = MESSAGES[locale].engine.network.renderer;
  const plan = planForNode(config, node.index, basePlan);
  const { gateway } = config.network.addressing;
  const out: string[] = [];
  const hostAssignments = plan.assignments.filter((a) => a.hostAddressed && a.link !== 'mesh');

  /** Roles (incl. sharing roles) whose address lives on `iface`. */
  const rolesOn = (iface: string) =>
    hostAssignments.filter((a) => a.iface === iface).map((a) => a.role);
  const primaryOn = (iface: string) =>
    hostAssignments.find((a) => a.iface === iface && !a.sharesAddressWith);

  const addressBlock = (iface: string): string[] => {
    const a = primaryOn(iface);
    if (!a) return [];
    return [
      `${INDENT}${addressLine(a, node)}`,
      ...(a.role === 'management' || rolesOn(iface).includes('management')
        ? [`${INDENT}gateway ${gateway}`]
        : []),
    ];
  };
  const method = (iface: string) => (primaryOn(iface) ? 'static' : 'manual');
  const comment = (iface: string, extra?: string) => {
    const roles = rolesOn(iface);
    const text = [roles.length ? roleNames(roles, locale) : undefined, extra]
      .filter(Boolean)
      .join(' · ');
    return text ? `# ${text}` : undefined;
  };
  // Without a line of its own an interface takes the MTU of the one below it.
  const mtuLine = (mtu: number, below = 1500) =>
    mtu !== 1500 || below !== 1500 ? `${INDENT}mtu ${mtu}` : undefined;
  const mtuOf = (iface: string) =>
    [...plan.links, ...plan.bridges].find((i) => i.name === iface)?.mtu ?? 1500;

  out.push(
    stanza([
      `# /etc/network/interfaces — ${node.fqdn}`,
      t.generatedBy(config.meta.pveVersion),
      nicNamingComment(plan, config.meta.pveVersion, locale),
      '',
      'auto lo',
      'iface lo inet loopback',
    ]),
  );

  const linkOf = (nic: string) => plan.links.find((l) => l.members.some((m) => m.name === nic));
  const meshPorts = new Set(plan.mesh?.ports ?? []);

  // Physical NICs.
  for (const nic of plan.nics) {
    if (meshPorts.has(nic.name)) continue;
    const link = linkOf(nic.name);
    if (!link) continue;
    if (link.kind === 'nic' && !link.bridge) {
      // The NIC itself carries traffic (dedicated Corosync, management, storage…).
      const unused = link.purposes.includes('unused');
      out.push(
        stanza([
          unused
            ? t.nicNotUsed(nic.name, nic.speed)
            : comment(
                nic.name,
                corosyncAlone(plan, link.name) ? t.speedDedicated(nic.speed) : nic.speed,
              ),
          !unused && `auto ${nic.name}`,
          `iface ${nic.name} inet ${method(nic.name)}`,
          ...addressBlock(nic.name),
          mtuLine(link.mtu),
        ]),
      );
    } else {
      out.push(
        stanza([
          link.kind === 'bond'
            ? t.nicMemberOf(nic.name, nic.speed, link.name)
            : t.nicPortOf(nic.name, nic.speed, link.bridge!),
          `iface ${nic.name} inet manual`,
          mtuLine(link.mtu),
        ]),
      );
    }
  }

  // Bonds.
  for (const link of plan.links.filter((l) => l.kind === 'bond')) {
    out.push(
      stanza([
        comment(link.name, link.bridge ? t.bondPortOf(link.bondMode!, link.bridge) : link.bondMode),
        `auto ${link.name}`,
        `iface ${link.name} inet ${method(link.name)}`,
        ...addressBlock(link.name),
        `${INDENT}bond-slaves ${link.members.map((m) => m.name).join(' ')}`,
        `${INDENT}bond-miimon 100`,
        `${INDENT}bond-mode ${link.bondMode}`,
        link.bondMode === '802.3ad' && `${INDENT}bond-xmit-hash-policy layer3+4`,
        link.bondMode === 'active-backup' && `${INDENT}bond-primary ${link.members[0]!.name}`,
        mtuLine(link.mtu),
      ]),
    );
  }

  // Bridges. One beside the main one can have an address of its own, for no traffic of the plan.
  const own = (br: Bridge) => {
    const ip = br.more?.subnet && !primaryOn(br.name) ? hostIp(br.more.subnet, node.hostId) : null;
    return ip && `${ip}/${br.more!.subnet.split('/')[1]}`;
  };
  for (const br of plan.bridges) {
    out.push(
      stanza([
        comment(
          br.name,
          br.more ? [t.moreBridge, br.more.note].filter(Boolean).join(': ') : t.vmBridge,
        ),
        `auto ${br.name}`,
        `iface ${br.name} inet ${own(br) ? 'static' : method(br.name)}`,
        ...(own(br) ? [`${INDENT}address ${own(br)}`] : addressBlock(br.name)),
        `${INDENT}bridge-ports ${br.port || 'none'}`,
        `${INDENT}bridge-stp off`,
        `${INDENT}bridge-fd 0`,
        br.vlanAware && `${INDENT}bridge-vlan-aware yes`,
        br.vlanAware && `${INDENT}bridge-vids 2-4094`,
        mtuLine(br.mtu, mtuOf(br.port)),
        // A reload takes the mesh address off `lo`; FRR puts it back when it starts. The check
        // before it keeps Proxmox VE 9 from waiting for itself at the start:
        // https://pve.proxmox.com/wiki/Full_Mesh_Network_for_Ceph_Server#Manual
        br === plan.bridges[0] &&
          config.meta.pveVersion === 8 &&
          plan.mesh?.mode.startsWith('frr') === true &&
          `${INDENT}post-up /usr/bin/systemctl is-active --quiet frr.service && /usr/bin/systemctl restart frr.service || true`,
      ]),
    );
  }

  // VLAN interfaces for host traffic.
  const vlanIfaces = hostAssignments.filter((a) => a.vlan !== null && !a.sharesAddressWith);
  for (const a of vlanIfaces) {
    out.push(
      stanza([
        comment(a.iface, `VLAN ${a.vlan}`),
        `auto ${a.iface}`,
        `iface ${a.iface} inet static`,
        ...addressBlock(a.iface),
        mtuLine(a.mtu, mtuOf(a.iface.slice(0, a.iface.lastIndexOf('.')))),
      ]),
    );
  }

  for (const n of plan.nets) {
    const address = netAddress(n, node);
    out.push(
      stanza([
        `# ${[n.name, `VLAN ${n.vlan}`].filter(Boolean).join(' · ')}`,
        `auto ${n.iface}`,
        `iface ${n.iface} inet ${address ? 'static' : 'manual'}`,
        !!address && `${INDENT}address ${address}`,
        mtuLine(1500, mtuOf(n.iface.slice(0, n.iface.lastIndexOf('.')))),
      ]),
    );
  }

  // Full mesh.
  if (plan.mesh) out.push(...renderMeshInterfaces(config, plan, node, locale));

  // Proxmox writes the SDN there; without this line no VNet comes up. At the end, as its
  // documentation says: https://pve.proxmox.com/pve-docs/chapter-pvesdn.html#pvesdn_installation
  out.push(stanza([t.source, 'source /etc/network/interfaces.d/*']));

  return out.join('\n\n') + '\n';
}

function renderMeshInterfaces(
  config: ProjectConfig,
  plan: NetworkPlan,
  node: NodeInfo,
  locale: Locale,
): string[] {
  const t = MESSAGES[locale].engine.network.renderer;
  const mesh = plan.mesh!;
  const mtu = mesh.mtu !== 1500 ? `${INDENT}mtu ${mesh.mtu}` : undefined;
  const peersOf = mesh.peers[node.index - 1]!;
  const header = t.meshHeader(mesh.mode, mesh.ports.length);
  const out: string[] = [header];

  switch (mesh.mode) {
    case 'frr-openfabric':
      mesh.ports.forEach((p, k) =>
        out.push(
          stanza([t.meshOpenFabric(p, peersOf[k]!), `auto ${p}`, `iface ${p} inet manual`, mtu]),
        ),
      );
      break;
    case 'frr-ospf':
      mesh.ports.forEach((p, k) =>
        out.push(
          stanza([
            t.meshOspf(p, peersOf[k]!),
            `auto ${p}`,
            `iface ${p} inet static`,
            `${INDENT}${addressLine(mesh, node, 32)}`,
            mtu,
          ]),
        ),
      );
      break;
    case 'routed-simple':
      mesh.ports.forEach((p, k) => {
        const peerIp = nodeIp(nodeInfo(config, peersOf[k]!), mesh.role, mesh.subnet);
        out.push(
          stanza([
            t.meshRouted(p, peersOf[k]!),
            `auto ${p}`,
            `iface ${p} inet static`,
            `${INDENT}${addressLine(mesh, node)}`,
            mtu,
            `${INDENT}up ip route add ${peerIp}/32 dev ${p}`,
            `${INDENT}down ip route del ${peerIp}/32`,
          ]),
        );
      });
      break;
    case 'broadcast-bond':
      mesh.ports.forEach((p) =>
        out.push(stanza([t.meshBondMember(p), `iface ${p} inet manual`, mtu])),
      );
      out.push(
        stanza([
          t.meshBroadcastBond,
          'auto bond-mesh',
          'iface bond-mesh inet static',
          `${INDENT}${addressLine(mesh, node)}`,
          `${INDENT}bond-slaves ${mesh.ports.join(' ')}`,
          `${INDENT}bond-miimon 100`,
          `${INDENT}bond-mode broadcast`,
          mtu,
        ]),
      );
      break;
  }
  return out;
}

// ---------------------------------------------------------------------------------------
// FRR (full mesh, routed)
// ---------------------------------------------------------------------------------------

export interface FrrFiles {
  daemon: 'fabricd' | 'ospfd';
  daemonsCommand: string;
  frrConf: string;
}

/** IS-IS/OpenFabric NET derived from the node's mesh address (unique per node). */
export function openFabricNet(ip: string): string {
  const digits = ip
    .split('.')
    .map((o) => o.padStart(3, '0'))
    .join('');
  return `49.0001.${digits.slice(0, 4)}.${digits.slice(4, 8)}.${digits.slice(8, 12)}.00`;
}

/** FRR files for `node`. Pass `config` so the node's own interface names are used. */
export function renderFrr(
  basePlan: NetworkPlan,
  node: NodeInfo,
  config?: ProjectConfig,
  // frr.conf has no prose comments; the parameter keeps the signature uniform.
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  _locale: Locale = 'en',
): FrrFiles | null {
  const plan = config ? planForNode(config, node.index, basePlan) : basePlan;
  const mesh = plan.mesh;
  if (!mesh || (mesh.mode !== 'frr-openfabric' && mesh.mode !== 'frr-ospf')) return null;
  const ip = nodeIp(node, mesh.role, mesh.subnet) ?? '0.0.0.0';
  const lines: string[] = [
    '# /etc/frr/frr.conf — ' + node.hostname,
    'frr defaults traditional',
    `hostname ${node.hostname}`,
    'log syslog warning',
    'ip forwarding',
    'no ipv6 forwarding',
    'service integrated-vtysh-config',
    '!',
  ];
  if (mesh.mode === 'frr-openfabric') {
    lines.push(
      'interface lo',
      ` ip address ${ip}/32`,
      ' ip router openfabric 1',
      ' openfabric passive',
      '!',
    );
    for (const p of mesh.ports) {
      lines.push(
        `interface ${p}`,
        ' ip router openfabric 1',
        ' openfabric csnp-interval 2',
        ' openfabric hello-interval 1',
        ' openfabric hello-multiplier 2',
        '!',
      );
    }
    lines.push(
      'line vty',
      '!',
      'router openfabric 1',
      ` net ${openFabricNet(ip)}`,
      ' lsp-gen-interval 1',
      ' max-lsp-lifetime 600',
      ' lsp-refresh-interval 180',
    );
    return {
      daemon: 'fabricd',
      daemonsCommand: "sed -i 's/^fabricd=no/fabricd=yes/' /etc/frr/daemons",
      frrConf: lines.join('\n') + '\n',
    };
  }
  lines.push('interface lo', ` ip address ${ip}/32`, ' ip ospf area 0', ' ip ospf passive', '!');
  for (const p of mesh.ports) {
    lines.push(`interface ${p}`, ' ip ospf area 0', ' ip ospf network point-to-point', '!');
  }
  lines.push('router ospf', ` ospf router-id ${ip}`, '!', 'line vty');
  return {
    daemon: 'ospfd',
    daemonsCommand: "sed -i 's/^ospfd=no/ospfd=yes/' /etc/frr/daemons",
    frrConf: lines.join('\n') + '\n',
  };
}

/** PVE 9 can manage OpenFabric/OSPF meshes as an SDN Fabric instead of hand-written frr.conf. */
export function renderSdnFabricSteps(
  config: ProjectConfig,
  plan: NetworkPlan,
  locale: Locale = 'en',
): string | null {
  const t = MESSAGES[locale].engine.network.renderer;
  const mesh = plan.mesh;
  if (!mesh || config.meta.pveVersion !== 9 || !mesh.mode.startsWith('frr')) return null;
  const proto = mesh.mode === 'frr-openfabric' ? 'OpenFabric' : 'OSPF';
  const nodes = allNodes(config);
  return (
    [
      t.fabricTitle,
      t.fabricAdd(proto),
      t.fabricFields(proto === 'OSPF', networkCidr(mesh.subnet)),
      t.fabricAddNodes,
      ...nodes.map((n) =>
        t.fabricNode(
          n.hostname,
          `${nodeIp(n, mesh.role, mesh.subnet)}`,
          planForNode(config, n.index, plan).mesh?.ports.join(', ') || '–',
        ),
      ),
      t.fabricApply,
    ].join('\n') + '\n'
  );
}

/** The name of the SDN fabric of a PVE 9 mesh (Proxmox allows at most 8 characters). */
export const MESH_FABRIC = 'mesh';

/**
 * The PVE 9 SDN fabric of an FRR mesh as `pvesh` commands: the fabric, then every server
 * with its router address and mesh ports. Null without such a mesh.
 */
export function sdnFabricCommands(
  config: ProjectConfig,
  plan: NetworkPlan,
): { fabric: string; nodes: { host: string; ip: string; command: string }[] } | null {
  const mesh = plan.mesh;
  if (!mesh || config.meta.pveVersion !== 9 || !mesh.mode.startsWith('frr')) return null;
  const protocol = mesh.mode === 'frr-openfabric' ? 'openfabric' : 'ospf';
  const area = protocol === 'ospf' ? ' --area 0' : '';
  const nodes = allNodes(config);
  if (nodes.some((n) => !nodeIp(n, mesh.role, mesh.subnet))) return null;
  return {
    fabric: `pvesh create /cluster/sdn/fabrics/fabric --id ${MESH_FABRIC} --protocol ${protocol} --ip_prefix ${networkCidr(mesh.subnet)}${area}`,
    nodes: nodes.map((n) => {
      const ip = nodeIp(n, mesh.role, mesh.subnet)!;
      // Without a port left for it, the design check says so; the fabric then has nothing to name.
      const ports = planForNode(config, n.index, plan).mesh?.ports ?? [];
      return {
        host: n.hostname,
        ip,
        command: `pvesh create /cluster/sdn/fabrics/node/${MESH_FABRIC} --node_id ${n.hostname} --protocol ${protocol} --ip ${ip}${ports.map((p) => ` --interfaces name=${p}`).join('')}`,
      };
    }),
  };
}

// ---------------------------------------------------------------------------------------
// Cluster-wide snippets
// ---------------------------------------------------------------------------------------

export function renderHosts(
  config: ProjectConfig,
  plan: NetworkPlan,
  locale: Locale = 'en',
): string {
  const t = MESSAGES[locale].engine.network.renderer;
  return (
    [
      t.hostsHeader,
      ...allNodes(config).map(
        (n) => `${roleIp(plan, 'management', n) ?? '?'}  ${n.fqdn} ${n.hostname}`,
      ),
    ].join('\n') + '\n'
  );
}

export function renderClusterCommands(
  config: ProjectConfig,
  plan: NetworkPlan,
  locale: Locale = 'en',
): string | null {
  const t = MESSAGES[locale].engine.network.renderer;
  if (config.cluster.deployment !== 'cluster') return null;
  const nodes = allNodes(config);
  const linkArgs = (n: (typeof nodes)[number]) => {
    const l0 = roleIp(plan, 'corosync0', n);
    const l1 = plan.assignments.some((a) => a.role === 'corosync1')
      ? roleIp(plan, 'corosync1', n)
      : null;
    return [l0 && `--link0 ${l0}`, l1 && `--link1 ${l1}`].filter(Boolean).join(' ');
  };
  const first = nodes[0]!;
  const lines = [
    t.createCluster(first.hostname),
    `pvecm create ${config.cluster.clusterName} ${linkArgs(first)}`.trimEnd(),
    '',
    t.joinCluster,
    ...nodes
      .slice(1)
      .map(
        (n) =>
          `pvecm add ${roleIp(plan, 'management', first)} ${linkArgs(n)}   ${t.onNode(n.hostname)}`,
      ),
    '',
    t.verify,
    'pvecm status',
  ];
  if (plan.derived.hasQDevice) {
    lines.push(
      '',
      t.qdeviceWitness,
      'apt install corosync-qnetd',
      t.qdeviceEveryNode,
      'apt install corosync-qdevice',
      t.qdeviceOneNode,
      `pvecm qdevice setup ${config.cluster.qdeviceAddress || '<QDEVICE-IP>'}   ${t.qdeviceGuideTab}`,
    );
  }
  return lines.join('\n') + '\n';
}

/** The numbers Proxmox VE offers for a new guest; its upper end is the first one beyond. */
export const nextIdOption = ({ from, to }: VmIdRange): string => `lower=${from},upper=${to + 1}`;

export function renderDatacenterCfg(
  config: ProjectConfig,
  plan: NetworkPlan,
  locale: Locale = 'en',
): string | null {
  const t = MESSAGES[locale].engine.network.renderer;
  if (config.cluster.deployment !== 'cluster') return null;
  const subnet = roleSubnet(plan, 'migration');
  const mgmt = roleSubnet(plan, 'management');
  if (!subnet || subnet === mgmt) return null;
  return (
    [
      t.datacenterHeader,
      config.storage.primary === 'zfs-replication' ? t.migrationAndReplication : t.migrationOnly,
      `migration: secure,network=${subnet}`,
      ...(config.cluster.haRequired ? ['ha: shutdown_policy=migrate'] : []),
      ...(config.cluster.vmIds ? [`next-id: ${nextIdOption(config.cluster.vmIds)}`] : []),
    ].join('\n') + '\n'
  );
}

export function renderCephInit(
  config: ProjectConfig,
  plan: NetworkPlan,
  locale: Locale = 'en',
): string | null {
  const t = MESSAGES[locale].engine.network.renderer;
  if (!hasCeph(config)) return null;
  const pub = roleSubnet(plan, 'cephPublic');
  const cluster = plan.assignments.find((a) => a.role === 'cephCluster')
    ? roleSubnet(plan, 'cephCluster')
    : null;
  return (
    [
      t.cephInit,
      `pveceph init --network ${pub}${cluster && cluster !== pub ? ` --cluster-network ${cluster}` : ''}`,
    ].join('\n') + '\n'
  );
}

/** All host IPs of a node, per role — used by the matrix. */
export function nodeAddresses(
  plan: NetworkPlan,
  node: NodeInfo,
): Partial<Record<TrafficRole, string>> {
  const out: Partial<Record<TrafficRole, string>> = {};
  for (const a of plan.assignments) {
    const ip = roleIp(plan, a.role, node);
    if (ip) out[a.role] = ip;
  }
  return out;
}

/** Addresses a role has across all nodes: `10.10.20.11 – .13`, or each one when they jump. */
export function addressRange(
  config: ProjectConfig,
  plan: NetworkPlan,
  role: TrafficRole,
): string | null {
  return rangeOf(allNodes(config).map((n) => roleIp(plan, role, n)));
}

export function rangeOf(ips: readonly (string | null)[]): string | null {
  const first = ips[0];
  const last = ips.at(-1);
  if (!first) return null;
  if (!last || first === last) return first;
  const all = ips.flatMap((ip) => ip ?? []);
  if (all.some((ip, i) => ipToInt(ip) !== ipToInt(first) + i)) return all.join(', ');
  return `${first} – .${intToIp(ipToInt(last)).split('.')[3]}`;
}

/** Addresses of `node` that do not follow its number, each with the traffic that uses it. */
export function ownAddresses(
  config: ProjectConfig,
  plan: NetworkPlan,
  node: NodeInfo,
): { address: string; roles: TrafficRole[] }[] {
  const { vlans } = config.network.addressing;
  const out = new Map<string, TrafficRole[]>();
  for (const role of new Set(plan.assignments.map((a) => a.role))) {
    const own = node.own?.[role];
    if (!own || roleIp(plan, role, node) !== own || !containsIp(vlans[role].subnet, own)) continue;
    out.set(own, [...(out.get(own) ?? []), role]);
  }
  return [...out].map(([address, roles]) => ({ address, roles }));
}

export function linkByName(plan: NetworkPlan, name: string): Link | undefined {
  return plan.links.find((l) => l.name === name);
}

/** Header comment explaining where the NIC names come from. */
function nicNamingComment(plan: NetworkPlan, pveVersion: 8 | 9, locale: Locale): string {
  const t = MESSAGES[locale].engine.network.renderer;
  const auto = plan.nics.filter((n) => n.name === n.slot);
  if (auto.length === 0) return t.namesAsEntered;
  const list =
    auto.length === plan.nics.length && auto.length > 2
      ? `nic0…nic${auto.length - 1}`
      : auto.map((n) => n.name).join(', ');
  return pveVersion === 9 && auto.length === plan.nics.length
    ? t.namesPinning(list)
    : t.namesReplace(list);
}
