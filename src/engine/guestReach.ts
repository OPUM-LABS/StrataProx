// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import type { Guest } from '../model/guests.ts';
import { configForNode } from '../model/nicNames.ts';
import type { ProjectConfig, TrafficRole } from '../model/schema.ts';
import { MESSAGES } from '../i18n/messages.ts';
import type { Locale } from '../i18n/types.ts';
import { currentReads, type ServerFacts } from '../model/serverFacts.ts';
import { guestVlans } from './guestVlans.ts';
import { mainBridge } from './mainBridge.ts';
import { guestNetwork, planForNode, planNetwork, type NetworkPlan } from './networkGenerator.ts';
import { allNodes } from './networkRenderer.ts';
import { linkVlans } from './switchPortPlan.ts';

/**
 * Which network the VMs come out in, and what an edit makes of it: a bridge that loses its port, or
 * gets the port of another network, takes its VMs along without anybody touching them. Pure.
 */

/** Where the VMs of a network come out on one server. */
type Place =
  /** The bridge has no port: they reach only each other. */
  | { at: 'inside' }
  /** In a tunnel, on whatever network carries it. */
  | { at: 'zone' }
  /** On the line to the internet, beside every switch. */
  | { at: 'router' }
  | {
      at: 'switch';
      /** null = untagged, and nobody has said the number. */
      vlan: number | null;
      /** The server sets the tag. */
      tagged: boolean;
      /** The network of the servers that is in the same place. */
      role: TrafficRole | null;
      /** Other VMs are in that VLAN too. */
      shared: boolean;
    };

/** Where the VMs of this network come out on one server; null = the design does not have it. */
function placeOf(c: ProjectConfig, plan: NetworkPlan, id: string): Place | null {
  const { stack, sdn, addressing } = c.network;
  const main = mainBridge(c);
  const vnet = stack === 'sdn' ? sdn.vnets.find((v) => v.id === id) : undefined;
  if (vnet && sdn.zoneType !== 'vlan') return { at: 'zone' };
  const [, on, number] = /^(\S+) VLAN (\d+)$/.exec(id) ?? [];
  const bridge = vnet ? main : (on ?? id);
  if (!plan.bridges.some((b) => b.name === bridge)) return null;
  const link = plan.links.find((l) => l.bridge === bridge);
  if (!link) return { at: 'inside' };
  if (link.to === 'router') return { at: 'router' };
  const { untagged, tagged } = linkVlans(c, plan, link);
  // Without SDN the main bridge stands for the first network of the VMs.
  const first = id === main && stack === 'linux';
  const tag = vnet?.tag ?? (number ? Number(number) : first && plan.bridges[0]?.vlanAware ? guestNetwork(c).id : null); // prettier-ignore
  const withTag = tag !== null && tag !== untagged;
  if (withTag ? !tagged.includes(tag) : untagged === null) return { at: 'inside' };
  const vlan = withTag ? tag : typeof untagged === 'number' ? untagged : null;
  const own = plan.assignments.filter((a) => a.role !== 'vm' && !a.sharesAddressWith);
  const role =
    // The VMs were put into the network of the servers, whatever port that one is on.
    first && addressing.uses?.vm === 'management'
      ? 'management'
      : (own.find((a) => (vlan === null ? a.link === link.name && a.vlan === null : addressing.vlans[a.role].id === vlan))?.role ?? null); // prettier-ignore
  const others = [
    ...(first || stack === 'sdn' ? [] : [guestNetwork(c).id]),
    ...guestVlans(c).flatMap((v) => (number === String(v.vlan) ? [] : [v.vlan])),
    ...(stack === 'sdn' ? sdn.vnets.flatMap((v) => (v.id === id ? [] : [v.tag])) : []),
  ];
  return { at: 'switch', vlan, tagged: withTag, role, shared: vlan !== null && others.includes(vlan) }; // prettier-ignore
}

/** Where VMs come out that nobody moved: a network of the servers, another VLAN, or none. */
export type Into = TrafficRole | `vlan:${number}` | 'plain' | 'router' | null;

/** undefined = as before, or nothing is known of before. */
function newPlace(was: Place | null, is: Place | null): Into | undefined {
  if (!was) return undefined;
  if (!is) return null;
  if (is.at === 'inside') return was.at === 'inside' ? undefined : null;
  // A bridge that gets its first line gets it on purpose, unless it is one of the servers.
  if (is.at === 'router') return was.at === 'router' || was.at === 'inside' ? undefined : 'router';
  if (is.at === 'zone' || was.at === 'zone') return undefined;
  if (is.role && !(was.at === 'switch' && was.role === is.role)) return is.role;
  if (was.at === 'inside') return undefined;
  const there = is.vlan === null ? 'plain' : (`vlan:${is.vlan}` as const);
  if (was.at === 'router') return there;
  if (was.vlan === is.vlan) return undefined;
  // A number that is only written down moves nobody, unless other VMs have it.
  if (was.vlan === null) return is.shared ? there : undefined;
  return is.vlan === null && !was.tagged ? undefined : there;
}

export interface MovedGuest {
  guest: Guest;
  /** The network it is in, as the guest calls it. */
  id: string;
  /** null = it reaches nothing any more. */
  into: Into;
  /** The servers it is so on. */
  hosts: string[];
}
export interface GuestReach {
  /** Where they run, or on some server when nobody knows where that is. */
  moved: MovedGuest[];
  /** Only on servers they do not run on: they cannot be moved there as before. */
  elsewhere: MovedGuest[];
}

/** The server each VM ran on when the servers were last read, by its number. */
export function guestHomes(servers: Readonly<Record<string, ServerFacts>>): Map<number, number> {
  const reads = Object.entries(currentReads({ ...servers }));
  const nodes = new Map(reads.map(([node, f]) => [f.host, Number(node)]));
  return new Map(
    reads.flatMap(([, f]) =>
      (f.guests.list ?? []).flatMap((g) => {
        const node = nodes.get(g.node);
        return node === undefined ? [] : [[g.id, node] as const];
      }),
    ),
  );
}

/** VMs that lose their network, or come out in another one, once `after` is built. */
export function guestReach(
  before: ProjectConfig,
  after: ProjectConfig,
  guests: readonly Guest[],
  {
    homes = new Map(),
    now = guests,
    runs,
  }: {
    homes?: ReadonlyMap<number, number>;
    /** The VMs after the edit, when it changes them too: a bridge gets another name. */
    now?: readonly Guest[];
    /** The servers that run: no VM was ever on one that is only planned. */
    runs?: ReadonlySet<number>;
  } = {},
): GuestReach {
  const out: GuestReach = { moved: [], elsewhere: [] };
  // From bridges to SDN and back every VM gets another network, and the plan says how.
  if (guests.length === 0 || before.network.stack !== after.network.stack) return out;
  const [was, is] = [planNetwork(before), planNetwork(after)];
  const nodes = allNodes(after).map((n) => n.index);
  const servers = allNodes(before).filter((n) => nodes.includes(n.index) && (!runs || runs.has(n.index)));
  const views = servers.map(({ index, hostname }) => ({
    ...{ index, hostname },
    old: [configForNode(before, index), planForNode(before, index, was)] as const,
    new: [configForNode(after, index), planForNode(after, index, is)] as const,
  }));
  const seen = new Map<string, { index: number; host: string; into: Into }[]>();
  const changes = (from: string, to: string) => {
    const key = `${from}|${to}`;
    const known = seen.get(key);
    if (known) return known;
    const list = views.flatMap((v) => {
      const into = newPlace(placeOf(...v.old, from), placeOf(...v.new, to));
      return into === undefined ? [] : [{ index: v.index, host: v.hostname, into }];
    });
    seen.set(key, list);
    return list;
  };
  const then = new Map(now.map((g) => [g.id, g]));
  for (const guest of guests) {
    const next = then.get(guest.id);
    if (guest.draft || !next) continue;
    const [a, b] = [guest, next].map((g) => [g.network, ...g.nets.map((n) => n.network)]);
    const nets = new Map(a!.flatMap((from, i) => (from && b![i] ? [[from, b![i]] as const] : [])));
    for (const [from, to] of nets) {
      const all = changes(from, to);
      const home = homes.get(guest.id);
      const known = home !== undefined && views.some((v) => v.index === home);
      const here = known ? all.filter((x) => x.index === home) : all;
      const list = here.length > 0 ? here : all;
      if (list.length === 0) continue;
      // Without any network is the worst, wherever that is.
      const into = list.some((x) => x.into === null) ? null : list[0]!.into;
      const hosts = list.filter((x) => x.into === into).map((x) => x.host);
      (here.length > 0 ? out.moved : out.elsewhere).push({ guest, id: from, into, hosts });
    }
  }
  return out;
}

/** The same without those that only cannot be moved to a server any more. */
export const movedGuests = (...of: Parameters<typeof guestReach>): MovedGuest[] =>
  guestReach(...of).moved;

/** `in VLAN 101`, `in the network Management`, `without a network`. */
export function intoText(into: Into, locale: Locale): string {
  const { trafficRole, place } = MESSAGES[locale].common.labels;
  if (into === null) return place.none;
  if (into === 'plain' || into === 'router') return place[into];
  return into.startsWith('vlan:')
    ? place.vlan(Number(into.slice(5)))
    : place.role(trafficRole[into as TrafficRole]);
}

/** What somebody has to know before the edit, a line for each place; none = nothing happens. */
export function reachLines({ moved, elsewhere }: GuestReach, locale: Locale): string[] {
  const { place } = MESSAGES[locale].common.labels;
  const by = [...new Set(moved.map((m) => m.into))].sort((a, b) => Number(b === null) - Number(a === null)); // prettier-ignore
  const hosts = [...new Set(elsewhere.map((m) => m.hosts.join(', ')))];
  return [
    ...by.map((into) => place.then(intoText(into, locale), namesOf(moved.filter((m) => m.into === into)))), // prettier-ignore
    ...hosts.map((h) => place.notThere(h, namesOf(elsewhere.filter((m) => m.hosts.join(', ') === h)))), // prettier-ignore
  ];
}

export const guestCalled = (g: Guest): string => g.name || String(g.id);

/** Their names, each once. */
export const namesOf = (list: readonly MovedGuest[]): string =>
  [...new Set(list.map((m) => guestCalled(m.guest)))].join(', ');

/** VMs that are in another network of the design now, by where they were and where they go. */
export function guestsSwitched(
  before: readonly Guest[],
  now: readonly Guest[],
): { from: string; to: string; guests: Guest[] }[] {
  const out = new Map<string, { from: string; to: string; guests: Guest[] }>();
  const nets = (g: Guest) => [g.network, ...g.nets.map((n) => n.network)];
  for (const g of now) {
    const old = before.find((b) => b.id === g.id);
    if (!old || !(g.seen ?? g.adopted)) continue;
    const [was, is] = [nets(old), nets(g)];
    is.forEach((to, i) => {
      const from = was[i];
      if (!from || !to || from === to) return;
      const key = `${from}|${to}`;
      const known = out.get(key) ?? { from, to, guests: [] };
      if (!known.guests.includes(g)) known.guests.push(g);
      out.set(key, known);
    });
  }
  return [...out.values()];
}
