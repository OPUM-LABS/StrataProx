// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { mainBridge } from './mainBridge.ts';
import { configForNode, namedNics } from '../model/nicNames.ts';
import { allNodes } from './networkRenderer.ts';
import { guestVlans } from './guestVlans.ts';
import { sameOnServers } from './portPlan.ts';
import { hostName } from '../model/naming.ts';
import type { ProjectConfig, TrafficRole } from '../model/schema.ts';
import { planForNode, planNetwork } from './networkGenerator.ts';
import { pickedFor } from '../model/switches.ts';
import { changedWhereActive } from '../model/inactive.ts';

/**
 * The network difference between a running cluster and its target, split into changes
 * (PLAN.md v1.9 item 2). Each change has a risk class: what it can interrupt while it is
 * carried out.
 */
export type NetworkRisk =
  /** Nothing loses its network, e.g. a new guest VLAN. */
  | 'none'
  /** Each server loses its network for a moment: one server at a time. */
  | 'server'
  /** The cluster as a whole is affected, e.g. the addresses Corosync uses. */
  | 'cluster';

export type NetworkChange =
  /** A VLAN of a traffic role added, removed, or with another tag or subnet. */
  | { area: 'vlan'; op: 'add' | 'remove' | 'change'; role: TrafficRole }
  /** An SDN VNet added, removed or changed. */
  | { area: 'vnet'; op: 'add' | 'remove' | 'change'; id: string }
  /** The SDN zone: its type, name or EVPN settings. */
  | { area: 'zone' }
  /** From Linux bridges to Proxmox SDN or back. */
  | { area: 'stack'; to: 'linux' | 'sdn' }
  /** Jumbo frames on the storage networks switched on or off. */
  | { area: 'mtu'; on: boolean }
  /** NICs, port assignment, bond modes or the switch features bonds rely on. */
  | { area: 'ports' }
  /** The VM bridges become VLAN-aware, or stop being it. */
  | { area: 'bridges'; vlanAware: boolean }
  /** A further network of the guests on the main bridge. */
  | { area: 'guestVlan'; op: 'add' | 'remove' | 'change'; vlan: number; name: string }
  /** Bridges beside the main one: added, removed or set in another way. */
  | { area: 'moreBridges'; what: string }
  | { area: 'serverNet'; op: 'add' | 'remove' | 'change'; vlan: number; name: string }
  /** VLANs of a cable that is not one of the servers, or of a free port of a switch. */
  | { area: 'portVlans' }
  /** The default gateway or the DNS server. */
  | { area: 'gateway' }
  /** The servers' management addresses or domain. */
  | { area: 'addresses' }
  /** The networks of the Corosync links. */
  | { area: 'corosync' };

export interface ClassifiedChange {
  change: NetworkChange;
  risk: NetworkRisk;
}

/** Network differences StrataProx does not plan, each with its reason. */
export type UnplannedNetwork = 'cephNetwork' | 'rename' | 'switchVlans';

export interface NetworkDiff {
  changes: ClassifiedChange[];
  unplanned: UnplannedNetwork[];
}

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

/** The cables and free ports whose VLANs somebody chose otherwise than before. */
export function portVlansChanged(before: ProjectConfig, after: ProjectConfig): string[] {
  const [was, now] = [before, after].map((c) => c.network.portVlans ?? {}) as [
    NonNullable<ProjectConfig['network']['portVlans']>,
    NonNullable<ProjectConfig['network']['portVlans']>,
  ];
  const plain = (v: (typeof was)[string] | undefined) => v && [v.untagged, v.tagged];
  return [...new Set([...Object.keys(was), ...Object.keys(now)])]
    .filter((k) => !same(plain(was[k]), plain(now[k])))
    .sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
}

/** Roles whose VLAN only guests use: a new or removed one interrupts nothing. */
const GUEST_ROLES: readonly TrafficRole[] = ['vm'];
const CEPH_ROLES: readonly TrafficRole[] = ['cephPublic', 'cephCluster'];
const COROSYNC_ROLES: readonly TrafficRole[] = ['corosync0', 'corosync1'];

export function riskOf(change: NetworkChange): NetworkRisk {
  switch (change.area) {
    case 'vlan':
      if (change.role === 'management') return 'cluster';
      if (COROSYNC_ROLES.includes(change.role)) return 'cluster';
      return GUEST_ROLES.includes(change.role) && change.op !== 'change' ? 'none' : 'server';
    case 'vnet':
    case 'guestVlan':
    case 'portVlans':
      return 'none';
    case 'zone':
    case 'addresses':
    case 'corosync':
      return 'cluster';
    case 'stack':
    case 'mtu':
    case 'ports':
    case 'bridges':
    case 'moreBridges':
    case 'serverNet':
    case 'gateway':
      return 'server';
  }
}

/**
 * Another assignment of the ports that comes to the same plan is no work on the servers: in the
 * design as it was, or as it is now, where a network has got its number.
 */
const layoutChanged = (before: ProjectConfig, after: ProjectConfig) => {
  const [was, now] = [before.network.portLayout, after.network.portLayout];
  return (
    !same(was ?? null, now ?? null) && ![before, after].some((c) => sameOnServers(c, was, now))
  );
};

/**
 * The ports each server really has: one that is told to have its own, and has the same as the rest,
 * is no work for anybody.
 */
const portsEach = (c: ProjectConfig, servers: number) =>
  Array.from({ length: servers }, (_, i) => {
    const own = c.network.nodePorts?.[String(i + 1)];
    return [
      namedNics(c, i + 1).map((n) => [n.name, n.group, n.position, n.speed]),
      own !== undefined && !same(own.portLayout, c.network.portLayout),
    ];
  });
/** The same for how they are used, where one of the two says it for this server alone. */
const layoutsEach = (before: ProjectConfig, after: ProjectConfig, servers: number) =>
  Array.from({ length: servers }, (_, i) => i + 1).some((node) => {
    const [a, b] = [before, after].map((c) => c.network.nodePorts?.[String(node)]);
    if (!a && !b) return false;
    const [was, now] = [configForNode(before, node), configForNode(after, node)];
    return layoutChanged(was, now);
  });
/**
 * Only its number was written down, or taken away: the servers have the network on the same
 * interface as before, without a tag.
 */
function onlyNumber(before: ProjectConfig, after: ProjectConfig, role: TrafficRole): boolean {
  const [was, now] = [before, after].map((c) => c.network.addressing.vlans[c.network.addressing.uses?.[role] ?? role]); // prettier-ignore
  if (!was || !now || was.subnet !== now.subnet || (was.id !== null && now.id !== null)) return false; // prettier-ignore
  const faces = (c: ProjectConfig) => {
    const base = planNetwork(c);
    return allNodes(c).map((n) => planForNode(c, n.index, base).assignments.find((a) => a.role === role)?.iface); // prettier-ignore
  };
  return same(faces(before), faces(after));
}
const vlanAware = (c: ProjectConfig) => planNetwork(c).bridges[0]?.vlanAware ?? false;
/** The bridges beside the main one, without what they are for: that is only a note. */
const others = (c: ProjectConfig) =>
  (c.network.bridges ?? []).map(({ name, vlanAware: aware, subnet }) => [name, aware, subnet]);
/** Which bridges are new, gone, or called otherwise; '' = none of it. */
function bridgesTold(before: ProjectConfig, after: ProjectConfig): string {
  const names = (c: ProjectConfig) => [mainBridge(c), ...(c.network.bridges ?? []).map((b) => b.name)]; // prettier-ignore
  const [was, is] = [names(before), names(after)];
  const renamed = was.length === is.length ? was.flatMap((n, i) => (n === is[i] || was.includes(is[i]!) || is.includes(n) ? [] : [[n, is[i]!] as const])) : []; // prettier-ignore
  const known = renamed.flat();
  return [
    ...renamed.map(([from, to]) => `${from} → ${to}`),
    ...is.filter((n) => !was.includes(n) && !known.includes(n)).map((n) => `+ ${n}`),
    ...was.filter((n) => !is.includes(n) && !known.includes(n)).map((n) => `– ${n}`),
  ].join(', ');
}

/** How the bonds use their links, where that depends on the switches somebody put them on. */
const bondModes = (c: ProjectConfig) =>
  Object.keys(c.network.portSwitch ?? {}).length > 0
    ? planNetwork(c)
        .links.filter((l) => pickedFor(c, l.members).some((i) => i !== null) && l.kind === 'bond')
        .map((l) => [l.name, l.bondMode])
    : [];

/** The same for servers whose cables go to other switches than those of the rest. */
const ownBondModes = (c: ProjectConfig) => {
  const plan = planNetwork(c);
  return Object.keys(c.network.nodeSwitches ?? {}).flatMap((node) => {
    const own = planForNode(c, Number(node), plan);
    return own === plan || c.network.nodePorts?.[node]
      ? []
      : [[node, own.links.map((l) => l.bondMode ?? '')]];
  });
};

export function diffNetwork(before: ProjectConfig, after: ProjectConfig): NetworkDiff {
  const b = before.network;
  const a = after.network;
  const changes: NetworkChange[] = [];
  const unplanned: UnplannedNetwork[] = [];

  if (b.switch.vlan8021q !== a.switch.vlan8021q) unplanned.push('switchVlans');
  // Servers that stay under another name; added and removed ones are planned.
  const count = (c: ProjectConfig) =>
    c.cluster.deployment === 'cluster' ? c.cluster.nodeCount : 1;
  const kept = Math.min(count(before), count(after));
  if (
    Array.from({ length: kept }, (_, i) => i + 1).some(
      (n) => hostName(before, n) !== hostName(after, n),
    )
  )
    unplanned.push('rename');

  // VLANs per traffic role. Management and Corosync are addresses, Ceph's are unplanned.
  const roles = new Set([
    ...(Object.keys(b.addressing.vlans) as TrafficRole[]),
    ...(Object.keys(a.addressing.vlans) as TrafficRole[]),
  ]);
  let addresses = false;
  let corosync = false;
  for (const role of roles) {
    // One without a network of its own has that of another.
    const was = b.addressing.vlans[b.addressing.uses?.[role] ?? role];
    const now = a.addressing.vlans[a.addressing.uses?.[role] ?? role];
    if (same(was, now) || onlyNumber(before, after, role)) continue;
    // With SDN the VNets are the VM networks, so this one is not used.
    if (role === 'vm' && (b.stack === 'sdn' || a.stack === 'sdn')) continue;
    const op = !was ? 'add' : !now ? 'remove' : 'change';
    if (role === 'management') addresses = true;
    else if (COROSYNC_ROLES.includes(role)) corosync = true;
    else if (CEPH_ROLES.includes(role) && was && now && was.subnet !== now.subnet) {
      if (!unplanned.includes('cephNetwork')) unplanned.push('cephNetwork');
    } else changes.push({ area: 'vlan', op, role });
  }
  // Every server's address on every network moves with the first host ID: with Ceph, the
  // monitors' addresses too.
  if (
    b.addressing.firstHostId !== a.addressing.firstHostId &&
    before.storage.primary === 'ceph' &&
    !unplanned.includes('cephNetwork')
  )
    unplanned.push('cephNetwork');
  if (
    addresses ||
    b.addressing.firstHostId !== a.addressing.firstHostId ||
    !same(b.addressing.own ?? {}, a.addressing.own ?? {}) ||
    !same(b.addressing.hostIds ?? {}, a.addressing.hostIds ?? {}) ||
    b.addressing.domain !== a.addressing.domain
  )
    changes.push({ area: 'addresses' });
  if (corosync || !b.oneCorosyncLink !== !a.oneCorosyncLink) changes.push({ area: 'corosync' });
  if (
    b.addressing.gateway !== a.addressing.gateway ||
    b.addressing.dnsServer !== a.addressing.dnsServer
  )
    changes.push({ area: 'gateway' });

  const stay = Math.min(count(before), count(after));
  if (
    !same(b.nicGroups, a.nicGroups) ||
    layoutChanged(before, after) ||
    !same(portsEach(before, stay), portsEach(after, stay)) ||
    layoutsEach(before, after, stay) ||
    b.switch.lacp8023ad !== a.switch.lacp8023ad ||
    b.switch.redundantSwitches !== a.switch.redundantSwitches ||
    !same(bondModes(before), bondModes(after)) ||
    !same(ownBondModes(before), ownBondModes(after))
  )
    changes.push({ area: 'ports' });
  if (
    before.backup.features.vlanAwareBridges !== after.backup.features.vlanAwareBridges &&
    vlanAware(before) !== vlanAware(after)
  )
    changes.push({ area: 'bridges', vlanAware: vlanAware(after) });
  const told = bridgesTold(before, after);
  if (told || !same(others(before), others(after)))
    changes.push({ area: 'moreBridges', what: told });
  const [oldNets, newNets] = [b.serverNets ?? [], a.serverNets ?? []];
  const facts = ({ vlan, subnet }: { vlan: number; subnet: string }) => [vlan, subnet];
  for (const n of newNets) {
    const was = oldNets.find((o) => o.id === n.id);
    const op = !was ? 'add' : same(facts(was), facts(n)) ? null : 'change';
    if (op) changes.push({ area: 'serverNet', op, vlan: n.vlan, name: n.name });
  }
  for (const o of oldNets)
    if (!newNets.some((n) => n.id === o.id))
      changes.push({ area: 'serverNet', op: 'remove', vlan: o.vlan, name: o.name });
  if (portVlansChanged(before, after).length > 0) changes.push({ area: 'portVlans' });
  const [oldVlans, newVlans] = [guestVlans(before), guestVlans(after)];
  for (const v of newVlans) {
    const was = oldVlans.find((w) => w.vlan === v.vlan);
    if (!was) changes.push({ area: 'guestVlan', op: 'add', vlan: v.vlan, name: v.name });
    else if (!same(was, v)) changes.push({ area: 'guestVlan', op: 'change', vlan: v.vlan, name: v.name }); // prettier-ignore
  }
  // Where the stack changes to SDN, the VNets take over.
  if (a.stack === 'linux' || b.stack === 'sdn')
    for (const w of oldVlans)
      if (!newVlans.some((v) => v.vlan === w.vlan))
        changes.push({ area: 'guestVlan', op: 'remove', vlan: w.vlan, name: w.name });
  if (changedWhereActive(before, after, 'network.jumboFramesStorage'))
    changes.push({ area: 'mtu', on: a.jumboFramesStorage });

  if (b.stack !== a.stack) changes.push({ area: 'stack', to: a.stack });
  // The SDN only matters where it is used: in the target.
  if (a.stack === 'sdn') {
    const was = b.stack === 'sdn' ? b.sdn : { ...a.sdn, vnets: [] };
    const { vnets: wasVnets, ...wasZone } = was;
    const { vnets: nowVnets, ...nowZone } = a.sdn;
    if (b.stack === 'sdn' && !same(wasZone, nowZone)) changes.push({ area: 'zone' });
    for (const v of nowVnets) {
      const old = wasVnets.find((w) => w.id === v.id);
      if (!old) changes.push({ area: 'vnet', op: 'add', id: v.id });
      else if (!same(old, v)) changes.push({ area: 'vnet', op: 'change', id: v.id });
    }
    for (const w of wasVnets)
      if (!nowVnets.some((v) => v.id === w.id))
        changes.push({ area: 'vnet', op: 'remove', id: w.id });
  }

  return { changes: changes.map((change) => ({ change, risk: riskOf(change) })), unplanned };
}
