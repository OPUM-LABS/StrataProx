import { containsIp, ipToInt, networkCidr, parseCidr } from '../lib/ipv4.ts';
import type { ProjectConfig, SdnZoneType, Vnet } from '../model/schema.ts';
import type { NetworkPlan } from './networkGenerator.ts';
import { allNodes, roleIp } from './networkRenderer.ts';

/**
 * Proxmox SDN generator: turns the zone/VNet design into `pvesh` commands for the
 * cluster-wide SDN configuration (/etc/pve/sdn). Pure and deterministic.
 */

export const SDN_ZONE_LABEL: Record<SdnZoneType, string> = {
  vlan: 'VLAN',
  vxlan: 'VXLAN',
  evpn: 'EVPN',
  simple: 'Simple',
};

/** VXLAN adds 50 bytes of headers; guests must use the underlay MTU minus this. */
export const VXLAN_OVERHEAD = 50;
export const EVPN_CONTROLLER_ID = 'evpn';

export interface SdnPlan {
  type: SdnZoneType;
  zoneId: string;
  /** VLAN zones: the bridge VNets are created on. */
  bridge: string;
  /** VXLAN/EVPN: underlay peer addresses (management network) and guest MTU. */
  peers: string[];
  mtu: number | null;
  /** EVPN: nodes that route traffic out of the overlay. */
  exitNodes: string[];
  vnets: Vnet[];
}

export interface SdnProblem {
  /** `critical` = the configuration cannot be applied as is; `warning` = risky. */
  severity: 'critical' | 'warning';
  vnet?: string;
  message: string;
}

/** True for zones whose VNet tag is a VXLAN VNI rather than an 802.1Q VLAN ID. */
export const usesVni = (type: SdnZoneType) => type === 'vxlan' || type === 'evpn';
/** Zones in which the Proxmox nodes route for the guests (gateway on the node). */
export const routesOnNode = (type: SdnZoneType) => type === 'evpn' || type === 'simple';

export function planSdn(config: ProjectConfig, plan: NetworkPlan): SdnPlan | null {
  if (config.network.stack !== 'sdn') return null;
  const sdn = config.network.sdn;
  const nodes = allNodes(config);
  const frontend = plan.links.find((l) => l.purposes.includes('frontend'));
  const mgmt = plan.assignments.find((a) => a.role === 'management');
  const overlay = usesVni(sdn.zoneType);
  return {
    type: sdn.zoneType,
    zoneId: sdn.zoneId,
    bridge: frontend?.bridge ?? 'vmbr0',
    peers: overlay
      ? nodes.map((n) => roleIp(plan, 'management', n)).filter((ip): ip is string => !!ip)
      : [],
    mtu: overlay ? (mgmt?.mtu ?? 1500) - VXLAN_OVERHEAD : null,
    exitNodes: sdn.zoneType === 'evpn' ? nodes.slice(0, 2).map((n) => n.hostname) : [],
    vnets: sdn.vnets,
  };
}

function overlaps(a: string, b: string): boolean {
  const x = parseCidr(a);
  const y = parseCidr(b);
  return x.network < y.network + y.size && y.network < x.network + x.size;
}

/** Everything that makes the SDN design invalid or risky. Empty when SDN is not used. */
export function sdnProblems(config: ProjectConfig, plan: NetworkPlan): SdnProblem[] {
  if (config.network.stack !== 'sdn') return [];
  const { zoneType, zoneId, vnets } = config.network.sdn;
  const problems: SdnProblem[] = [];
  const crit = (message: string, vnet?: string) =>
    problems.push({ severity: 'critical', message, vnet });
  const warn = (message: string, vnet?: string) =>
    problems.push({ severity: 'warning', message, vnet });

  if (vnets.length === 0) crit(`Zone ${zoneId} has no VNets — guests cannot attach to it`);

  const seenIds = new Set<string>();
  const seenTags = new Map<number, string>();
  // Infrastructure networks the host itself uses (guest VM traffic excluded).
  const infra = plan.assignments.filter((a) => a.role !== 'vm');
  const infraVlans = new Map(
    infra.filter((a) => a.vlan !== null).map((a) => [a.vlan!, a.role] as const),
  );

  for (const v of vnets) {
    if (seenIds.has(v.id)) crit(`VNet ID ${v.id} is used twice`, v.id);
    seenIds.add(v.id);

    if (zoneType !== 'simple') {
      const other = seenTags.get(v.tag);
      if (other) crit(`${v.id} and ${other} use the same tag ${v.tag}`, v.id);
      seenTags.set(v.tag, v.id);
      if (zoneType === 'vlan' && v.tag > 4094)
        crit(`${v.id}: VLAN tag ${v.tag} is above 4094 (VLAN zones use 802.1Q IDs)`, v.id);
      if (zoneType === 'vlan' && infraVlans.has(v.tag))
        warn(
          `${v.id} uses VLAN ${v.tag}, which also carries the host’s own ${infraVlans.get(v.tag)} traffic — guests would join that network`,
          v.id,
        );
    }

    if (v.gateway && !v.subnet) crit(`${v.id}: a gateway needs a subnet`, v.id);
    if (v.subnet && v.gateway) {
      const { network, size } = parseCidr(v.subnet);
      const g = ipToInt(v.gateway);
      if (!containsIp(v.subnet, v.gateway))
        crit(`${v.id}: gateway ${v.gateway} is outside ${networkCidr(v.subnet)}`, v.id);
      else if (size > 2 && (g === network || g === network + size - 1))
        crit(`${v.id}: gateway ${v.gateway} is the network or broadcast address`, v.id);
    }
    if (v.subnet) {
      const clash = infra.find(
        (a) => a.hostAddressed && !a.sharesAddressWith && overlaps(a.subnet, v.subnet),
      );
      if (clash)
        warn(
          `${v.id}: subnet ${networkCidr(v.subnet)} overlaps the ${clash.role} network ${networkCidr(clash.subnet)}`,
          v.id,
        );
      const twin = vnets.find((o) => o !== v && o.subnet && overlaps(o.subnet, v.subnet));
      if (twin && vnets.indexOf(twin) > vnets.indexOf(v))
        crit(`${v.id} and ${twin.id} have overlapping subnets`, v.id);
    }
    if (routesOnNode(zoneType) && (!v.subnet || !v.gateway))
      warn(
        `${v.id}: ${SDN_ZONE_LABEL[zoneType]} zones route on the nodes — without a subnet and gateway its guests cannot leave the VNet`,
        v.id,
      );
  }
  return problems;
}

const shellQuote = (s: string) => `'${s.replace(/'/g, `'\\''`)}'`;

/** `pvesh` commands that create the zone, VNets and subnets, then apply the config. */
export function renderSdnCommands(config: ProjectConfig, plan: NetworkPlan): string | null {
  const sdn = planSdn(config, plan);
  if (!sdn) return null;
  const nodes = allNodes(config);
  const lines: string[] = [
    `# Proxmox SDN — ${SDN_ZONE_LABEL[sdn.type]} zone "${sdn.zoneId}" with ${sdn.vnets.length} VNet${sdn.vnets.length === 1 ? '' : 's'}`,
    `# Cluster-wide: run once on any node (or use Datacenter → SDN in the GUI).`,
  ];

  if (sdn.type === 'evpn') {
    lines.push(
      '',
      `# EVPN needs FRR's python tools on every node:`,
      `apt install frr-pythontools   # on ${nodes.length === 1 ? 'the node' : nodes.map((n) => n.hostname).join(', ')}`,
      '',
      `# BGP-EVPN controller (peers = all nodes' management addresses)`,
      `pvesh create /cluster/sdn/controllers --controller ${EVPN_CONTROLLER_ID} --type evpn --asn ${config.network.sdn.evpnAsn} --peers ${sdn.peers.join(',')}`,
    );
  }

  lines.push('', '# Zone');
  const zoneOpts: string[] = [`--zone ${sdn.zoneId}`, `--type ${sdn.type}`];
  if (sdn.type === 'vlan') zoneOpts.push(`--bridge ${sdn.bridge}`);
  if (sdn.type === 'vxlan') zoneOpts.push(`--peers ${sdn.peers.join(',')}`);
  if (sdn.type === 'evpn')
    zoneOpts.push(
      `--controller ${EVPN_CONTROLLER_ID}`,
      `--vrf-vxlan ${config.network.sdn.evpnVrfVni}`,
      `--exitnodes ${sdn.exitNodes.join(',')}`,
    );
  if (sdn.mtu !== null) zoneOpts.push(`--mtu ${sdn.mtu}`);
  zoneOpts.push('--ipam pve');
  lines.push(`pvesh create /cluster/sdn/zones ${zoneOpts.join(' ')}`);

  for (const v of sdn.vnets) {
    lines.push('', `# VNet ${v.id}${v.alias ? ` — ${v.alias}` : ''}`);
    const opts = [`--vnet ${v.id}`, `--zone ${sdn.zoneId}`];
    if (sdn.type !== 'simple') opts.push(`--tag ${v.tag}`);
    if (v.alias) opts.push(`--alias ${shellQuote(v.alias)}`);
    lines.push(`pvesh create /cluster/sdn/vnets ${opts.join(' ')}`);
    if (v.subnet) {
      const sub = [`--subnet ${networkCidr(v.subnet)}`, '--type subnet'];
      if (v.gateway) sub.push(`--gateway ${v.gateway}`);
      if (v.snat && routesOnNode(sdn.type)) sub.push('--snat 1');
      lines.push(`pvesh create /cluster/sdn/vnets/${v.id}/subnets ${sub.join(' ')}`);
    }
  }

  lines.push(
    '',
    '# Apply (reloads the network on every node), then check the status',
    'pvesh set /cluster/sdn',
    'pvesh get /cluster/resources --type sdn',
  );
  return lines.join('\n') + '\n';
}

/** One line for the summary, e.g. “VLAN zone guests on vmbr0 · 2 VNets (100, 200)”. */
export function describeSdn(config: ProjectConfig, plan: NetworkPlan): string | null {
  const sdn = planSdn(config, plan);
  if (!sdn) return null;
  const where =
    sdn.type === 'vlan'
      ? ` on ${sdn.bridge}`
      : sdn.type === 'simple'
        ? ' (per node)'
        : ` over ${sdn.peers.length} peer${sdn.peers.length === 1 ? '' : 's'}, MTU ${sdn.mtu}`;
  const tags = sdn.type === 'simple' ? '' : ` (${sdn.vnets.map((v) => v.tag).join(', ')})`;
  return `${SDN_ZONE_LABEL[sdn.type]} zone ${sdn.zoneId}${where} · ${sdn.vnets.length} VNet${sdn.vnets.length === 1 ? '' : 's'}${tags}`;
}
