// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { inManagement } from '../model/maintenance.ts';
import { overlaps } from '../lib/ipv4.ts';
import { configForNode, withPortSettings } from '../model/nicNames.ts';
import {
  MAX_SERVER_NETS,
  type PortLink,
  type ProjectConfig,
  type ServerNet,
  type TrafficRole,
} from '../model/schema.ts';
import type { Guest } from '../model/guests.ts';
import { hostIdOf } from '../model/serverOrder.ts';
import type { ServerFacts } from '../model/serverFacts.ts';
import { takenVlans, subnetAlong } from './guestVlans.ts';
import { mainBridge } from './mainBridge.ts';
import { moreBridges, removeBridge, subnetFrom } from './moreBridges.ts';
import { planForNode, planNetwork, type Link, type NetworkPlan } from './networkGenerator.ts';
import type { Locale } from '../i18n/types.ts';
import { allNodes } from './networkRenderer.ts';
import { usesOf } from './networkUse.ts';
import { moveNetwork } from './portPlan.ts';
import { netKey } from './router.ts';
import {
  portSets,
  setServerVlan,
  withLinks,
  withNetOn,
  withoutNet,
  type PortsOf,
} from './serverPorts.ts';

/**
 * Networks of the servers with a job of their own, beside those StrataProx plans: a Linux VLAN with
 * an address on every server. It is on the bridge of the guests, unless the assignment of the ports
 * has it on others (`nets` of a link). Pure.
 */

type Config = ProjectConfig;

export const serverNets = (c: Config): ServerNet[] => c.network.serverNets ?? [];

function withNets(c: Config, list: ServerNet[]): Config {
  const network = { ...c.network, serverNets: list };
  if (list.length === 0) Reflect.deleteProperty(network, 'serverNets');
  return { ...c, network };
}

/** Every assignment of ports there is. */
function mapLayouts(c: Config, map: (l: PortLink) => PortLink): Config {
  const network = { ...c.network };
  if (network.portLayout) network.portLayout = network.portLayout.map(map);
  if (network.nodePorts)
    network.nodePorts = Object.fromEntries(
      Object.entries(network.nodePorts).map(([node, own]) => [
        node,
        own.portLayout ? { ...own, portLayout: own.portLayout.map(map) } : own,
      ]),
    );
  return { ...c, network };
}

/** All subnets of the design. */
function takenSubnets(c: Config): string[] {
  const { addressing, sdn, guestVlans, bridges, oob } = c.network;
  return [
    ...Object.values(addressing.vlans).map((v) => v.subnet),
    ...sdn.vnets.map((v) => v.subnet),
    ...(guestVlans ?? []).map((v) => v.subnet),
    ...(bridges ?? []).map((b) => b.subnet),
    ...serverNets(c).map((n) => n.subnet),
    ...(inManagement(c) ? [] : [oob.subnet]),
  ].filter(Boolean);
}
export const isSubnetFree = (c: Config, subnet: string): boolean =>
  !takenSubnets(c).some((x) => overlaps(x, subnet));

/** A subnet nothing in the design has. */
function freeSubnet(c: Config, vlan: number): string {
  const taken = takenSubnets(c);
  const all = [vlan, ...Array.from({ length: 254 }, (_, i) => i + 1)].filter((n) => n < 255);
  return all.map((n) => `10.10.${n}.0/24`).find((s) => !taken.some((x) => overlaps(x, s))) ?? '';
}

/** One more, with this VLAN or the next free one from 60 on. */
export function addServerNet(c: Config, wanted?: number): Config {
  const list = serverNets(c);
  if (list.length >= MAX_SERVER_NETS) return c;
  const taken = takenVlans(c);
  let vlan = wanted ?? 60;
  while (wanted === undefined && taken.has(vlan) && vlan < 4094) vlan++;
  if (taken.has(vlan)) return c;
  let n = 1;
  while (list.some((x) => x.id === `net${n}`)) n++;
  return withNets(c, [...list, { id: `net${n}`, name: '', vlan, subnet: freeSubnet(c, vlan) }]);
}

export const changeServerNet = (
  c: Config,
  id: string,
  patch: Partial<Omit<ServerNet, 'id'>>,
): Config => {
  const was = serverNets(c).find((n) => n.id === id);
  if (!was) return c;
  if (patch.vlan !== undefined && patch.vlan !== was.vlan && takenVlans(c).has(patch.vlan))
    return c;
  // Named after its VLAN, its subnet goes along, as that of the VMs' networks does (round 30).
  const to = patch.vlan !== undefined && patch.subnet === undefined && !c.meta.running ? subnetAlong(was.subnet, was.vlan, patch.vlan) : null; // prettier-ignore
  const all = to && isSubnetFree(c, to) ? { ...patch, subnet: to } : patch;
  return withNets(
    c,
    serverNets(c).map((n) => (n.id === id ? { ...n, ...all } : n)),
  );
};

export function removeServerNet(c: Config, id: string): Config {
  const next = withNets(
    c,
    serverNets(c).filter((n) => n.id !== id),
  );
  const plain = mapLayouts(next, (l) => withoutNet(l, id));
  const { router } = plain.network;
  if (!router?.routes?.[netKey(id)]) return plain;
  const routes = { ...router.routes };
  delete routes[netKey(id)];
  return { ...plain, network: { ...plain.network, router: { ...router, routes } } };
}

// --- What a network of the servers sits on ----------------------------------------------------

/** A bridge, by its name on every server, or the bond or port of servers that are all alike. */
export type Seat = { bridge: string } | { link: string };
export const seatName = (s: Seat): string => ('bridge' in s ? s.bridge : s.link);

const viewsOf = (c: Config): { at: PortsOf; plan: NetworkPlan; view: Config }[] => {
  const base = planNetwork(c);
  return portSets(c).map((at) => ({
    at,
    plan: planForNode(c, at.nodes[0]!, base),
    view: at.own ? configForNode(c, at.nodes[0]!) : c,
  }));
};
const linkOn = (plan: NetworkPlan, s: Seat): Link | undefined =>
  plan.links.find((l) => ('bridge' in s ? l.bridge === s.bridge : !l.bridge && l.name === s.link));

/** On a cable to the router of the internet line the servers would not find each other. */
const reaches = (plan: NetworkPlan, s: Seat): boolean => {
  const link = linkOn(plan, s);
  return link !== undefined && !link.to;
};

/**
 * Where a network can sit: a bridge that has a port on every server, as the others could not be
 * reached without one; a bond or a port that every server has by this name.
 */
export function seats(c: Config): Seat[] {
  const views = viewsOf(c);
  const [first] = views;
  if (!first) return [];
  const bridges = first.plan.bridges
    .map((b): Seat => ({ bridge: b.name }))
    .filter((s) => views.every((v) => reaches(v.plan, s)));
  const links = first.plan.links
    .flatMap((l): Seat[] => (l.bridge ? [] : [{ link: l.name }]))
    .filter((s) => views.every((v) => reaches(v.plan, s)));
  return [...bridges, ...links];
}

/** What runs on each of them, on whichever server; empty = nothing does. */
export function seatUses(c: Config, locale: Locale): Map<string, string[]> {
  const out = new Map<string, string[]>();
  for (const { plan } of viewsOf(c))
    for (const l of plan.links) {
      const name = l.bridge ?? l.name;
      const uses = usesOf(c, plan, l, locale).map((u) => (u.startsWith(`${name} `) ? u.slice(name.length + 1) : u)).filter((u) => u !== name); // prettier-ignore
      out.set(name, [...new Set([...(out.get(name) ?? []), ...uses])]);
    }
  return out;
}

/** What it sits on, by server where they differ: `pve1, pve3: nic1 · pve2: vmbr0`. */
export function seatsNow(c: Config, what: TrafficRole | { net: string }): string {
  const hosts = new Map(allNodes(c).map((n) => [n.index, n.hostname]));
  const by = new Map<string, string[]>();
  for (const { at, plan } of viewsOf(c)) {
    const on = seatOf(plan.links.find((l) => l.name === linkOfNet(plan, what)));
    const name = on ? seatName(on) : '–';
    by.set(name, [...(by.get(name) ?? []), ...at.nodes.flatMap((n) => hosts.get(n) ?? [])]);
  }
  return [...by].map(([name, on]) => `${on.join(', ')}: ${name}`).join(' · ');
}

const linkOfNet = (plan: NetworkPlan, what: TrafficRole | { net: string }): string | undefined =>
  typeof what === 'string'
    ? plan.assignments.find((a) => a.role === what)?.link
    : plan.nets.find((n) => n.id === what.net)?.link;

const seatOf = (l: Link | undefined): Seat | null =>
  l ? (l.bridge ? { bridge: l.bridge } : { link: l.name }) : null;

/** What it sits on now; null = not the same on every server, or on the cables between them. */
export function seatNow(c: Config, what: TrafficRole | { net: string }): Seat | null {
  const found = viewsOf(c).map(({ plan }) =>
    seatOf(plan.links.find((l) => l.name === linkOfNet(plan, what))),
  );
  const [one] = found;
  return one && found.every((s) => s && seatName(s) === seatName(one)) ? one : null;
}

/** Whether it runs on the cables between the servers, on one of them at least: it stays there. */
export const onCables = (c: Config, role: TrafficRole): boolean =>
  viewsOf(c).some((v) => v.plan.assignments.some((a) => a.role === role && a.link === 'mesh'));

/**
 * It sits there from now on, on every server. One with a VLAN keeps it as a tag, so that `vmbr1.40`
 * becomes `vmbr0.40`; what is in the same VLAN goes along, as it is the same network.
 */
export function withSeat(c: Config, what: TrafficRole | { net: string }, to: Seat): Config {
  if (typeof what === 'string' && onCables(c, what)) return c;
  const id = typeof what === 'string' ? null : what.net;
  const vlan = typeof what === 'string' ? c.network.addressing.vlans[what].id : null;
  return viewsOf(c).reduce((next, { at, plan }) => {
    const link = linkOn(plan, to);
    const ref = link?.members[0]?.ref;
    // It is there already: then its tag stays, too.
    if (!ref || link?.name === linkOfNet(plan, what)) return next;
    return withLinks(next, at, (view) => {
      if (id !== null) return withNetOn(view, id, ref);
      // A server where it had no port of its own so far gets it as well.
      const has = planNetwork(view).assignments.some((a) => a.role === what);
      if (!has || !view.network.switch.vlan8021q)
        return moveNetwork(view, what as TrafficRole, ref);
      // The same as at the port itself: no other network gets another tag by it.
      const now = planNetwork(view);
      const there = now.links.find((l) => l.members.some((m) => m.ref === ref));
      const bySwitch = vlan !== null && now.links.some((l) => l.name === linkOfNet(now, what) && l.native === vlan); // prettier-ignore
      const free = !there?.open && there?.native == null && !now.assignments.some((a) => a.link === there?.name && a.vlan === null); // prettier-ignore
      const untagged = vlan === null || (bySwitch && free);
      const r = setServerVlan(view, ref, vlan ?? 'native', untagged ? 'untagged' : 'tagged', true);
      return 'no' in r ? moveNetwork(view, what as TrafficRole, ref) : r.layout;
    });
  }, c);
}

// --- As typed, and as read ---------------------------------------------------------------------

/**
 * `vmbr1.99` as the name of a bridge: it is a VLAN on one. With what it sits on, or why it cannot
 * be made; null = it is no such name.
 */
export function asVlan(
  c: Config,
  text: string,
): {
  on: string;
  vlan: number;
  seat: Seat | null;
  no: 'unknown' | 'noPort' | 'router' | 'taken' | null;
  /** The bond or port that was typed, when it is `on` that has it. */
  under: string | null;
} | null {
  const m = /^([A-Za-z][\w-]*)\.(\d{1,4})$/.exec(text.trim());
  const vlan = Number(m?.[2]);
  if (!m || vlan < 1 || vlan > 4094) return null;
  const all = seats(c);
  // A bond or port under a bridge: the VLAN is on the bridge then.
  const over = [...new Set(viewsOf(c).map((v) => v.plan.links.find((l) => l.name === m[1])?.bridge))]; // prettier-ignore
  const under = over.length === 1 && over[0] && over[0] !== m[1] ? m[1]! : null;
  const on = under ? over[0]! : m[1]!;
  const seat = all.find((s) => seatName(s) === on) ?? null;
  const bridge = [mainBridge(c), ...moreBridges(c).map((b) => b.name)].includes(on);
  const toRouter = viewsOf(c).some((v) => v.plan.links.some((l) => l.to && (l.bridge ?? l.name) === on)); // prettier-ignore
  const no = !seat
    ? toRouter
      ? 'router'
      : bridge
        ? 'noPort'
        : 'unknown'
    : takenVlans(c).has(vlan)
      ? 'taken'
      : null;
  return { on, vlan, seat, no, under };
}

/**
 * That VLAN as a network of the servers. The bridge whose name it was to be goes, when it was only
 * added for it and nothing says anything about it yet.
 */
export function vlanInstead(
  c: Config,
  vlan: number,
  seat: Seat,
  bridge: string,
  guests: readonly Guest[],
): Config {
  const next = addServerNet(c, vlan);
  const made = serverNets(next).at(-1);
  if (next === c || !made) return c;
  const was = moreBridges(c).find((b) => b.name === bridge);
  // What the bridge was to be for is what the network is for.
  const called = was?.note ? changeServerNet(next, made.id, { name: was.note }) : next;
  const done = withSeat(called, { net: made.id }, seat);
  const used =
    seatName(seat) === bridge ||
    viewsOf(c).some((v) => v.plan.links.some((l) => l.bridge === bridge)) ||
    guests.some((g) => [g.network, ...g.nets.map((n) => n.network)].some((n) => n === bridge || n.startsWith(`${bridge} VLAN `))); // prettier-ignore
  return was && !was.subnet && !used ? removeBridge(done, bridge) : done;
}

/** VLAN interfaces with an address on this server that the design does not have. */
export function unplannedNets(c: Config, node: number, facts: ServerFacts) {
  const plan = planForNode(c, node, planNetwork(c));
  const known = new Set([
    ...plan.assignments.map((a) => a.iface),
    ...plan.nets.map((n) => n.iface),
  ]);
  const hostId = hostIdOf(c, node);
  const taken = takenVlans(c);
  const subnets = [
    ...plan.assignments.filter((a) => a.hostAddressed).map((a) => a.subnet),
    ...plan.nets.map((n) => n.subnet),
  ].filter(Boolean);
  return facts.live.ifaces.flatMap((i) => {
    const m = i.kind === 'vlan' && !known.has(i.name) && /^(.+)\.(\d{1,4})$/.exec(i.name);
    const subnet = subnetFrom(i.addrs[0], hostId);
    if (!m || !subnet || taken.has(Number(m[2])) || subnets.some((s) => overlaps(s, subnet)))
      return [];
    return [{ iface: i.name, on: m[1]!, vlan: Number(m[2]), subnet }];
  });
}

/** The design with those of this server, on what they sit on there. */
export function withServerNets(c: Config, node: number, facts: ServerFacts): Config {
  return unplannedNets(c, node, facts).reduce((x, { on, vlan, subnet }) => {
    const next = addServerNet(x, vlan);
    const made = serverNets(next).at(-1);
    if (next === x || !made) return x;
    const named = changeServerNet(next, made.id, { subnet });
    // Each server says it of its own ports: another one may have it somewhere else.
    const own = named.network.nodePorts?.[String(node)] ? [node] : [undefined];
    return own.reduce((y, n) => {
      const view = n === undefined ? y : configForNode(y, n);
      const link = planForNode(y, node, planNetwork(y)).links.find((l) => (l.bridge ?? l.name) === on); // prettier-ignore
      const ref = link?.members[0]?.ref;
      return ref ? withPortSettings(y, { portLayout: withNetOn(view, made.id, ref) }, n) : y;
    }, named);
  }, c);
}

/** The same network on the ports this server has it on, once another one has brought it. */
export function withNetPlaces(c: Config, node: number, facts: ServerFacts): Config {
  if (!c.network.nodePorts?.[String(node)]) return c;
  return serverNets(c).reduce((x, net) => {
    const plan = planForNode(x, node, planNetwork(x));
    const iface = facts.live.ifaces.find(
      (i) => i.kind === 'vlan' && i.name.endsWith(`.${net.vlan}`),
    );
    const on = iface?.name.slice(0, -String(net.vlan).length - 1);
    const ref = plan.links.find((l) => (l.bridge ?? l.name) === on)?.members[0]?.ref;
    return ref
      ? withPortSettings(x, { portLayout: withNetOn(configForNode(x, node), net.id, ref) }, node)
      : x;
  }, c);
}
