// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { mainBridge } from './mainBridge.ts';
import { isWithoutCable } from '../model/noCable.ts';
import { MESSAGES } from '../i18n/messages.ts';
import type { Locale } from '../i18n/types.ts';
import { guestVlans } from './guestVlans.ts';
import { linkVlans } from './switchPortPlan.ts';
import { describeNics } from '../model/derive.ts';
import { configForNode, nodesWithOwnNicNames, nodesWithOwnPorts } from '../model/nicNames.ts';
import type { PlanStorage } from '../model/extraStorage.ts';
import type { ProjectConfig, TrafficRole } from '../model/schema.ts';
import { describeLink, netAddress, planForNode, planNetwork, type Link, type NetworkPlan, type PlanNet, type RoleAssignment, roleLabel } from './networkGenerator.ts'; // prettier-ignore
import { currentReads, type ServerFacts } from '../model/serverFacts.ts';
import { allNodes, rangeOf, roleIp } from './networkRenderer.ts';
import { networkRows } from './networks.ts';

/**
 * Servers that differ (PLAN.md v1.35): an imported cluster keeps the ports and the hardware
 * each server really has. These helpers word what was one value for all of them. Pure.
 */

/** One text when it is the same for every server, else `… (pve1, pve2); … (pve3)`. */
export function byServer(config: ProjectConfig, textOf: (node: number) => string): string {
  const groups = new Map<string, string[]>();
  for (const n of allNodes(config)) {
    const text = textOf(n.index);
    groups.set(text, [...(groups.get(text) ?? []), n.hostname]);
  }
  return groups.size === 1
    ? [...groups.keys()][0]!
    : [...groups].map(([text, hosts]) => `${text} (${hosts.join(', ')})`).join('; ');
}

/** The same for a small place: `nic4, pve3: nic5` – what most servers have, then the others. */
export function mostlyBy(config: ProjectConfig, textOf: (node: number) => string): string {
  const groups = new Map<string, string[]>();
  for (const n of allNodes(config)) {
    const text = textOf(n.index);
    groups.set(text, [...(groups.get(text) ?? []), n.hostname]);
  }
  const [first, ...rest] = [...groups].sort((a, b) => b[1].length - a[1].length);
  return [first?.[0] ?? '', ...rest.map(([text, hosts]) => `${hosts.join(', ')}: ${text}`)].join(', '); // prettier-ignore
}

/** The network ports, e.g. `2× 10 GbE + 2× 1 GbE`, by server where they differ. */
export const nicsByServer = (config: ProjectConfig, locale: Locale = 'en'): string =>
  byServer(config, (node) => describeNics(configForNode(config, node), locale));

/** The names of the servers a storage is limited to, or null when all have it. */
export const storageHosts = (
  config: ProjectConfig,
  p: Pick<PlanStorage, 'nodes'>,
): string | null =>
  p.nodes
    ? allNodes(config)
        .filter((n) => p.nodes!.includes(n.index))
        .map((n) => n.hostname)
        .join(', ')
    : null;

export interface PortGroup {
  /** Servers with these ports; '' = all of them. */
  hosts: string;
  /** The first of them. */
  node: number;
  plan: NetworkPlan;
}

/** What a port is called and what runs on it: alike on two servers when this is. */
const portsKey = (p: NetworkPlan): string =>
  JSON.stringify([
    p.nics.map((n) => [n.name, n.speed]),
    p.links.map((l) => [l.name, l.members.map((m) => m.name), l.bridge, l.purposes, l.mtu, l.native, l.vlans]), // prettier-ignore
    p.mesh?.ports,
    p.nets.map((n) => n.iface),
  ]);

/** Where the cables of a server go otherwise than those of the others. */
const switchesKey = (config: ProjectConfig, node: number | undefined): string =>
  Object.entries((node && config.network.nodeSwitches?.[String(node)]) || {}).sort(([a], [b]) => a.localeCompare(b)).join(); // prettier-ignore

/** The network plan of the servers, once for those whose ports are alike, by name too. */
export function portGroups(
  config: ProjectConfig,
  plan: NetworkPlan,
  /** Those with other ports without a cable, or with cables to other switches, are not alike. */
  byCable = false,
): PortGroup[] {
  const cables = byCable ? config.network.noCable : undefined;
  const switches = byCable ? config.network.nodeSwitches : undefined;
  if (nodesWithOwnNicNames(config).length === 0 && !cables && !switches)
    return [{ hosts: '', node: 1, plan }];
  const groups = new Map<string, { hosts: string[]; node: number; plan: NetworkPlan }>();
  for (const n of allNodes(config)) {
    const own = planForNode(config, n.index, plan);
    const key = [portsKey(own), cables?.[String(n.index)]?.join(), switchesKey(config, switches && n.index)].join('|'); // prettier-ignore
    const known = groups.get(key);
    if (known) known.hosts.push(n.hostname);
    else groups.set(key, { hosts: [n.hostname], node: n.index, plan: own });
  }
  const all = [...groups.values()];
  return all.map((g) => ({ ...g, hosts: all.length > 1 ? g.hosts.join(', ') : '' }));
}

/** One picture of ports to show and to change. */
export interface PortView {
  /** The first server it is about; changes go to its assignment. */
  node: number;
  hosts: string;
  /** The design as it is for these servers. */
  config: ProjectConfig;
  plan: NetworkPlan;
  /** Every server a change counts for, when there are more than the ones shown; else ''. */
  alike: string;
}

/**
 * The ports to arrange: one picture when every server has the same ones under the same names. A
 * server with ports of its own has its own picture; the others share one assignment, but each
 * is shown with the names it has.
 */
export function portViews(
  config: ProjectConfig,
  plan: NetworkPlan,
  /** Also apart when only the switches are others. */
  bySwitch = false,
): PortView[] {
  const own = new Set(nodesWithOwnPorts(config));
  const nodes = allNodes(config);
  const shared = nodes.filter((n) => !own.has(n.index));
  const views = new Map<string, { node: number; hosts: string[]; plan: NetworkPlan }>();
  for (const n of nodes) {
    const mine = planForNode(config, n.index, plan);
    const key = own.has(n.index) ? `own ${n.index}` : portsKey(mine) + (bySwitch ? switchesKey(config, n.index) : ''); // prettier-ignore
    const known = views.get(key);
    if (known) known.hosts.push(n.hostname);
    else views.set(key, { node: n.index, hosts: [n.hostname], plan: mine });
  }
  return [...views.values()].map((v) => ({
    ...{ node: v.node, hosts: v.hosts.join(', '), plan: v.plan },
    config: configForNode(config, v.node),
    alike:
      own.has(v.node) || v.hosts.length === shared.length
        ? ''
        : shared.map((n) => n.hostname).join(', '),
  }));
}

/** The ports a network runs on, by server where they are called differently. */
export function portsOfNetwork(
  config: ProjectConfig,
  plan: NetworkPlan,
  role: TrafficRole,
): { hosts: string; name: string | null; link: Link | undefined }[] {
  return portGroups(config, plan).reduce<ReturnType<typeof portsOfNetwork>>((out, g) => {
    const row = networkRows(configForNode(config, g.node), g.plan).find((r) => r.role === role);
    const name = row?.kind === 'own' ? row.link : null;
    const known = out.find((x) => x.name === name);
    if (known) known.hosts += `, ${g.hosts}`;
    else out.push({ hosts: g.hosts, name, link: g.plan.links.find((l) => l.name === name) });
    return out;
  }, []);
}

/** The interface and the ports of every network of the plan, by server where they differ. */
/** A link, and which of its ports have no cable on this server: they carry nothing. */
function described(config: ProjectConfig, node: number, l: Link, locale: Locale): string {
  const out = l.members.filter((m) => isWithoutCable(config, node, m.ref)).map((m) => m.name);
  const { noCable } = MESSAGES[locale].engine.switchFaces;
  return `${describeLink(l, locale)}${out.length > 0 ? `; ${out.join(', ')}: ${noCable}` : ''}`;
}

export function trafficPorts(
  config: ProjectConfig,
  plan: NetworkPlan,
  locale: Locale,
  meshText: (ports: string) => string,
): { a: RoleAssignment; iface: string; carrier: string }[] {
  const plans = new Map(allNodes(config).map((n) => [n.index, planForNode(config, n.index, plan)]));
  return plan.assignments.map((a) => {
    const by = (text: (p: NetworkPlan, there: RoleAssignment, node: number) => string) =>
      byServer(config, (node) => {
        const p = plans.get(node)!;
        const there = p.assignments.find((x) => x.role === a.role && x.vnet === a.vnet);
        return there ? text(p, there, node) : '—';
      });
    return {
      a,
      iface: by((_, there) => there.iface),
      carrier: by((p, { link }, node) => {
        if (link === 'mesh') return p.mesh ? meshText(p.mesh.ports.join(' + ')) : 'mesh';
        const l = p.links.find((x) => x.name === link);
        return l ? described(config, node, l, locale) : link;
      }),
    };
  });
}

/** The same of the networks with a job of their own (engine/serverNets.ts), ready to be shown. */
export function netPorts(config: ProjectConfig, plan: NetworkPlan, locale: Locale) {
  const plans = new Map(allNodes(config).map((n) => [n.index, planForNode(config, n.index, plan)]));
  return plan.nets.map((n) => {
    const by = (text: (p: NetworkPlan, there: PlanNet, node: number) => string) =>
      byServer(config, (node) => {
        const p = plans.get(node)!;
        const there = p.nets.find((x) => x.id === n.id);
        return there ? text(p, there, node) : '—';
      });
    return {
      ...{ id: n.id, vlan: n.vlan, subnet: n.subnet || '—', mtu: 1500 },
      name: n.name || `VLAN ${n.vlan}`,
      iface: by((_, there) => there.iface),
      carrier: by((p, { link }, node) => {
        const l = p.links.find((x) => x.name === link);
        return l ? described(config, node, l, locale) : link;
      }),
      addresses:
        rangeOf(allNodes(config).map((x) => netAddress(n, x)?.split('/')[0] ?? null)) ?? '—',
    };
  });
}

/** Every bridge, ready to be shown: its port, its VLANs, what it is for. Empty with only the main one. */
export function bridgeTable(
  config: ProjectConfig,
  plan: NetworkPlan,
  locale: Locale,
): { name: string; port: string; vlans: string; note: string }[] {
  if (plan.bridges.length < 2) return [];
  const M = MESSAGES[locale];
  const plans = new Map(allNodes(config).map((n) => [n.index, planForNode(config, n.index, plan)]));
  return plan.bridges.map((b) => ({
    name: b.name,
    port: byServer(config, (node) => plans.get(node)!.bridges.find((x) => x.name === b.name)?.port || M.wizard.bridges.noPort), // prettier-ignore
    vlans: byServer(config, (node) => {
      const p = plans.get(node)!;
      const link = p.links.find((l) => l.bridge === b.name);
      if (!link) return '—';
      const { untagged, tagged } = linkVlans(configForNode(config, node), p, link);
      const plain = untagged === null ? [] : [untagged === 'native' ? M.wizard.network.untagged : `${untagged} (${M.wizard.network.untagged})`]; // prettier-ignore
      return [...plain, ...tagged].join(', ') || '—';
    }),
    note: b.more ? b.more.note || '—' : M.wizard.bridges.forVms,
  }));
}

/** The networks of the VMs that are a VLAN on their bridge, beside the first one. */
export const guestVlanRows = (config: ProjectConfig, plan: NetworkPlan, locale: Locale) =>
  guestVlans(config).map((v) => {
    const vm = trafficPorts(config, plan, locale, (x) => x).find((r) => r.a.role === 'vm');
    // Beside an SDN it is on the bridge, not in a VNet of another number (round 32).
    return { name: v.name || `VLAN ${v.vlan}`, iface: config.network.stack === 'sdn' ? mainBridge(config) : (vm?.iface ?? '—'), carrier: vm?.carrier ?? '—', vlan: v.vlan, subnet: v.subnet || '—' }; // prettier-ignore
  });

/** What a line about traffic is called; a VNet by what it is for. */
export const trafficName = (config: ProjectConfig, a: RoleAssignment, locale: Locale): string => {
  const alias = a.vnet && config.network.sdn.vnets.find((v) => v.id === a.vnet)?.alias;
  return alias ? `${alias} (${a.vnet})` : roleLabel(a.role, locale);
};

/**
 * The interface that has each network on the servers, as read, where all of them agree: a VLAN
 * can sit on the bond although the plan puts it on the bridge.
 */
export function interfacesRead(
  config: ProjectConfig,
  plan: NetworkPlan,
  servers: Record<string, ServerFacts>,
  /** The cluster as it runs, while the design has a change of it: what was read is about that. */
  before?: ProjectConfig,
): Map<string, string> {
  const reads = currentReads(servers);
  const ran = before && planNetwork(before);
  const ifaceOf = (c: ProjectConfig, base: NetworkPlan, role: TrafficRole) =>
    allNodes(c).map((n) => planForNode(c, n.index, base).assignments.find((a) => a.role === role)?.iface).join(); // prettier-ignore
  const out = new Map<string, string>();
  for (const a of plan.assignments) {
    if (before && ran && ifaceOf(before, ran, a.role) !== ifaceOf(config, plan, a.role)) continue;
    const names = allNodes(config).map((n) => {
      const ip = roleIp(plan, a.role, n);
      const has = reads[String(n.index)]?.live.ifaces.find((i) =>
        i.addrs.some((x) => ip !== null && x.split('/')[0] === ip.split('/')[0]),
      );
      return has?.name;
    });
    const [first] = names;
    if (first && names.every((x) => x === first)) out.set(a.role, first);
  }
  return out;
}

/** Networks of the servers with packets of another size on some of them. */
export function mtuDiffers(
  config: ProjectConfig,
): { role: TrafficRole; by: { mtu: number; hosts: string[] }[] }[] {
  const base = planNetwork(config);
  const found = new Map<TrafficRole, Map<number, string[]>>();
  for (const n of allNodes(config))
    for (const a of planForNode(config, n.index, base).assignments) {
      if (!a.hostAddressed || a.sharesAddressWith) continue;
      const by = found.get(a.role) ?? new Map<number, string[]>();
      by.set(a.mtu, [...(by.get(a.mtu) ?? []), n.hostname]);
      found.set(a.role, by);
    }
  return [...found].flatMap(([role, by]) =>
    by.size < 2 ? [] : [{ role, by: [...by].map(([mtu, hosts]) => ({ mtu, hosts })) }],
  );
}

/** The notes of the plan; one that names a port says on which server it is called that. */
export function planNotes(config: ProjectConfig, plan: NetworkPlan, locale: Locale): string[] {
  if (nodesWithOwnNicNames(config).length === 0) return plan.notes;
  const nodes = allNodes(config);
  const notes = new Map<string, string[]>();
  for (const n of nodes)
    for (const note of new Set(planNetwork(config, n.index, locale).notes))
      notes.set(note, [...(notes.get(note) ?? []), n.hostname]);
  return [...notes].map(([note, hosts]) =>
    hosts.length === nodes.length ? note : `${hosts.join(', ')}: ${note}`,
  );
}

/** Every bond there is on any server, by name. */
export const bondNames = (config: ProjectConfig, plan: NetworkPlan): string[] => [
  ...new Set(
    portGroups(config, plan).flatMap((g) =>
      g.plan.links.flatMap((l) => (l.kind === 'bond' ? [l.name] : [])),
    ),
  ),
];

/** Heading of a group's table: the title, with the servers when they differ. */
export const groupTitle = (title: string, g: PortGroup): string =>
  g.hosts ? `${title}: ${g.hosts}` : title;
