// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { rules as enRules } from '../i18n/en/rules/index.ts';
import { MESSAGES } from '../i18n/messages.ts';
import type { Locale } from '../i18n/types.ts';
import { DEFAULT_BRIDGE, pveAlias } from '../model/schema.ts';
import { containsIp, ipToInt, networkCidr, overlaps, parseCidr } from '../lib/ipv4.ts';
import {
  DEFAULT_SDN,
  type ProjectConfig,
  type SdnZoneType,
  type TrafficRole,
  type Vnet,
} from '../model/schema.ts';
import { usesVni, VXLAN_OVERHEAD, type NetworkPlan } from './networkGenerator.ts';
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

/** What is wrong, as data; each language turns it into a sentence (t.rules.network.sdnProblem). */
export type SdnProblemText =
  | { code: 'noVnets'; zone: string }
  | { code: 'duplicateId'; id: string }
  | { code: 'duplicateTag'; id: string; other: string; tag: number }
  | { code: 'tagRange'; id: string; tag: number }
  | { code: 'nameTaken'; id: string }
  | { code: 'infraVlan'; id: string; tag: number; role: TrafficRole }
  | { code: 'gatewayWithoutSubnet'; id: string }
  | { code: 'gatewayOutside'; id: string; gateway: string; subnet: string }
  | { code: 'gatewayReserved'; id: string; gateway: string }
  | { code: 'infraOverlap'; id: string; subnet: string; role: TrafficRole; infraSubnet: string }
  | { code: 'vnetOverlap'; id: string; other: string }
  | { code: 'noGateway'; id: string; zone: SdnZoneType }
  | { code: 'noCoreRoute'; zone: string; subnets: string };

export interface SdnProblem {
  /** `critical` = the configuration cannot be applied as is; `warning` = risky. */
  severity: 'critical' | 'warning';
  vnet?: string;
  text: SdnProblemText;
  /** English sentence; also part of the acceptance fingerprint, so it must stay English. */
  message: string;
}

/** A VNet for the plan's guest VLAN: what a cluster switching to SDN starts with. */
export function guestVnet(vlans: ProjectConfig['network']['addressing']['vlans']): Vnet {
  const vm = vlans.vm;
  const tag = vm?.id ?? 100;
  return {
    id: `vnet${tag}`,
    alias: 'VMs',
    tag,
    subnet: vm?.subnet ?? '',
    gateway: '',
    snat: false,
  };
}

/** No VNets, or only the one a new project has: switching to SDN then takes the plan's VM VLAN. */
export const untouchedVnets = (vnets: Vnet[]) =>
  vnets.length === 0 || JSON.stringify(vnets) === JSON.stringify(DEFAULT_SDN.vnets);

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
    bridge: frontend?.bridge ?? config.network.bridge ?? DEFAULT_BRIDGE,
    peers: overlay
      ? nodes.map((n) => roleIp(plan, 'management', n)).filter((ip): ip is string => !!ip)
      : [],
    mtu: overlay ? (mgmt?.mtu ?? 1500) - VXLAN_OVERHEAD : null,
    exitNodes: sdn.zoneType === 'evpn' ? nodes.slice(0, 2).map((n) => n.hostname) : [],
    vnets: sdn.vnets,
  };
}

/** Everything that makes the SDN design invalid or risky. Empty when SDN is not used. */
export function sdnProblems(config: ProjectConfig, plan: NetworkPlan): SdnProblem[] {
  if (config.network.stack !== 'sdn') return [];
  const { zoneType, zoneId, vnets } = config.network.sdn;
  const problems: SdnProblem[] = [];
  const add = (severity: SdnProblem['severity'], text: SdnProblemText, vnet?: string) =>
    problems.push({ severity, text, message: enRules.network.sdnProblem(text), vnet });
  const crit = (text: SdnProblemText, vnet?: string) => add('critical', text, vnet);
  const warn = (text: SdnProblemText, vnet?: string) => add('warning', text, vnet);

  if (vnets.length === 0) crit({ code: 'noVnets', zone: zoneId });

  const seenIds = new Set<string>();
  const seenTags = new Map<number, string>();
  // Infrastructure networks the host itself uses (guest VM traffic excluded).
  const infra = plan.assignments.filter((a) => a.role !== 'vm');
  const { vlans } = config.network.addressing;
  // On a port of its own a network is untagged there, and in its VLAN on the switch all the same.
  const infraVlans = new Map(
    infra.flatMap((a) => {
      const vlan = a.vlan ?? (a.sharesAddressWith || a.link === 'mesh' ? null : vlans[a.role].id);
      return vlan === null ? [] : [[vlan, a.role] as const];
    }),
  );
  const names = new Set([...plan.bridges.map((b) => b.name), ...plan.links.map((l) => l.name), ...plan.nics.map((n) => n.name)]); // prettier-ignore

  for (const v of vnets) {
    if (seenIds.has(v.id)) crit({ code: 'duplicateId', id: v.id }, v.id);
    seenIds.add(v.id);
    if (names.has(v.id)) crit({ code: 'nameTaken', id: v.id }, v.id);

    if (zoneType !== 'simple') {
      const other = seenTags.get(v.tag);
      if (other) crit({ code: 'duplicateTag', id: v.id, other, tag: v.tag }, v.id);
      seenTags.set(v.tag, v.id);
      if (zoneType === 'vlan' && v.tag > 4094)
        crit({ code: 'tagRange', id: v.id, tag: v.tag }, v.id);
      if (zoneType === 'vlan' && infraVlans.has(v.tag))
        warn({ code: 'infraVlan', id: v.id, tag: v.tag, role: infraVlans.get(v.tag)! }, v.id);
    }

    if (v.gateway && !v.subnet) crit({ code: 'gatewayWithoutSubnet', id: v.id }, v.id);
    if (v.subnet && v.gateway) {
      const { network, size } = parseCidr(v.subnet);
      const g = ipToInt(v.gateway);
      if (!containsIp(v.subnet, v.gateway))
        crit(
          { code: 'gatewayOutside', id: v.id, gateway: v.gateway, subnet: networkCidr(v.subnet) },
          v.id,
        );
      else if (size > 2 && (g === network || g === network + size - 1))
        crit({ code: 'gatewayReserved', id: v.id, gateway: v.gateway }, v.id);
    }
    if (v.subnet) {
      const clash = infra.find(
        (a) => a.hostAddressed && !a.sharesAddressWith && overlaps(a.subnet, v.subnet),
      );
      if (clash)
        warn(
          {
            code: 'infraOverlap',
            id: v.id,
            subnet: networkCidr(v.subnet),
            role: clash.role,
            infraSubnet: networkCidr(clash.subnet),
          },
          v.id,
        );
      const twin = vnets.find((o) => o !== v && o.subnet && overlaps(o.subnet, v.subnet));
      if (twin && vnets.indexOf(twin) > vnets.indexOf(v))
        crit({ code: 'vnetOverlap', id: v.id, other: twin.id }, v.id);
    }
    if (routesOnNode(zoneType) && (!v.subnet || !v.gateway))
      warn({ code: 'noGateway', id: v.id, zone: zoneType }, v.id);
  }
  // EVPN routes its VNets on the nodes: without BGP to the core (or SNAT), nothing outside
  // the cluster knows where their subnets are.
  if (zoneType === 'evpn' && config.network.sdn.corePeers.length === 0) {
    const routed = vnets.filter((v) => v.subnet && v.gateway && !v.snat).map((v) => v.subnet);
    if (routed.length) warn({ code: 'noCoreRoute', zone: zoneId, subnets: routed.join(', ') });
  }
  return problems;
}

/** With what the VNets are for, as the table calls them, in place of their IDs. */
export function withVnetNames(config: ProjectConfig, text: SdnProblemText): SdnProblemText {
  const name = (id: string) => config.network.sdn.vnets.find((v) => v.id === id)?.alias || id;
  // Of these the ID itself is what is wrong.
  if (!('id' in text) || text.code === 'duplicateId' || text.code === 'nameTaken') return text;
  return { ...text, id: name(text.id), ...('other' in text && { other: name(text.other) }) };
}

const shellQuote = (s: string) => `'${s.replace(/'/g, `'\\''`)}'`;

/** `pvesh` commands that create one VNet of the zone and its subnet (not yet applied). */
export function vnetCreate(sdn: SdnPlan, v: Vnet): string[] {
  const opts = [`--vnet ${v.id}`, `--zone ${sdn.zoneId}`];
  if (sdn.type !== 'simple') opts.push(`--tag ${v.tag}`);
  if (v.alias) opts.push(`--alias ${shellQuote(pveAlias(v.alias))}`);
  const lines = [`pvesh create /cluster/sdn/vnets ${opts.join(' ')}`];
  if (v.subnet) {
    const sub = [`--subnet ${networkCidr(v.subnet)}`, '--type subnet'];
    if (v.gateway) sub.push(`--gateway ${v.gateway}`);
    if (v.snat && routesOnNode(sdn.type)) sub.push('--snat 1');
    lines.push(`pvesh create /cluster/sdn/vnets/${v.id}/subnets ${sub.join(' ')}`);
  }
  return lines;
}

/** The ID Proxmox gives a VNet's subnet: `<zone>-<network>-<prefix>`. */
export function subnetId(zoneId: string, subnet: string): string {
  return `${zoneId}-${networkCidr(subnet).replace('/', '-')}`;
}

/** ID of the BGP controller of an exit node: letters and digits only, e.g. `bgppve1`. */
export const bgpControllerId = (host: string) =>
  // The end of a long name is kept: the number is there.
  `bgp${host
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '')
    .slice(-17)}`;

/** `pvesh` commands that create the zone, VNets and subnets, then apply the config. */
export function renderSdnCommands(
  config: ProjectConfig,
  plan: NetworkPlan,
  locale: Locale = 'en',
): string | null {
  const t = MESSAGES[locale].engine.network.sdn;
  const sdn = planSdn(config, plan);
  if (!sdn) return null;
  const nodes = allNodes(config);
  const lines: string[] = [
    t.header(SDN_ZONE_LABEL[sdn.type], sdn.zoneId, sdn.vnets.length),
    t.clusterWide,
  ];

  if (sdn.type === 'evpn') {
    lines.push(
      '',
      t.evpnTools,
      `apt install frr-pythontools   ${t.onNodes(nodes.map((n) => n.hostname))}`,
      '',
      t.evpnController,
      `pvesh create /cluster/sdn/controllers --controller ${EVPN_CONTROLLER_ID} --type evpn --asn ${config.network.sdn.evpnAsn} --peers ${sdn.peers.join(',')}`,
    );
  }

  // The exit nodes announce the VNet subnets to the core routers (one BGP controller each).
  const core = config.network.sdn;
  if (sdn.type === 'evpn' && core.corePeers.length) {
    const ebgp = core.coreAsn !== core.evpnAsn;
    const mgmt = plan.assignments.find((a) => a.role === 'management');
    const remote = mgmt && core.corePeers.some((ip) => !containsIp(mgmt.subnet, ip));
    lines.push('', t.coreController(core.corePeers.join(', '), core.coreAsn, ebgp));
    for (const host of sdn.exitNodes)
      lines.push(
        [
          `pvesh create /cluster/sdn/controllers --controller ${bgpControllerId(host)} --type bgp`,
          `--node ${host} --asn ${core.evpnAsn} --peers ${core.corePeers.join(',')}`,
          ...(ebgp ? ['--ebgp 1'] : []),
          ...(ebgp && remote ? ['--ebgp-multihop 2'] : []),
        ].join(' '),
      );
    const exits = nodes
      .filter((n) => sdn.exitNodes.includes(n.hostname))
      .map((n) => roleIp(plan, 'management', n))
      .filter((ip): ip is string => !!ip);
    lines.push(t.coreSide(exits.join(', '), core.evpnAsn));
  }

  lines.push('', t.zone);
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

  for (const v of sdn.vnets)
    lines.push('', `# VNet ${v.id}${v.alias ? ` — ${v.alias}` : ''}`, ...vnetCreate(sdn, v));

  lines.push('', t.apply, 'pvesh set /cluster/sdn', 'pvesh get /cluster/resources --type sdn');
  return lines.join('\n') + '\n';
}

/** One line for the summary, e.g. “VLAN zone main on vmbr0 · 2 VNets (100, 200)”. */
export function describeSdn(
  config: ProjectConfig,
  plan: NetworkPlan,
  locale: Locale = 'en',
): string | null {
  const t = MESSAGES[locale].engine.network.sdn;
  const sdn = planSdn(config, plan);
  if (!sdn) return null;
  const zone = SDN_ZONE_LABEL[sdn.type];
  const count = sdn.vnets.length;
  const tags = sdn.vnets.map((v) => v.tag).join(', ');
  switch (sdn.type) {
    case 'vlan':
      return t.summaryVlan(zone, sdn.zoneId, sdn.bridge, count, tags);
    case 'simple':
      return t.summarySimple(zone, sdn.zoneId, count);
    default:
      return t.summaryOverlay(zone, sdn.zoneId, sdn.peers.length, sdn.mtu, count, tags);
  }
}
