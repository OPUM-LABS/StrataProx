// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { withCable } from '../model/order.ts';
import {
  configForNode,
  namedNics,
  nodesWithOwnPorts,
  withPortSettings,
} from '../model/nicNames.ts';
import { NIC_SPEED_GBPS } from '../model/derive.ts';
import {
  MAX_NIC_GROUPS,
  MAX_NICS_PER_GROUP,
  type CableChoice,
  type NicGroup,
  type NicSpeed,
  type PortLink,
  type ProjectConfig,
  type TrafficRole,
} from '../model/schema.ts';
import { lacpAcross, bondSwitches, noVlansAtAll } from '../model/switches.ts';
import { guestVlans } from './guestVlans.ts';
import { guestNetwork, planNetwork, type NetworkPlan, type PlanNic } from './networkGenerator.ts';
import { mapRefs, sharedPortNodes } from './ownPorts.ts';
import { explicitLayout, layoutWithRefs, portCards, ROLE_OF, settled, withStorageKept, type PortCard } from './portPlan.ts'; // prettier-ignore

/**
 * What can be done with the ports of servers in their picture: how many there are, how fast each
 * one is, which work together as a bond, and which VLANs run on them. Pure.
 */

type Config = ProjectConfig;

/** Servers with the same ports: a change counts for each of them. */
export interface PortsOf {
  nodes: number[];
  /** They have ports of their own, not those all others share. */
  own: boolean;
}

/** Those that share the common ports first, then the others, alike ones together. */
export function portSets(c: Config): PortsOf[] {
  const shared = sharedPortNodes(c);
  const own = new Map<string, number[]>();
  const like = (n: { nicGroups: readonly NicGroup[] }) => JSON.stringify(n.nicGroups.map((g) => [g.count, g.speed, g.rdma ?? false])); // prettier-ignore
  for (const node of nodesWithOwnPorts(c)) {
    const { nicGroups, portLayout, cables, jack, apart } = c.network.nodePorts![String(node)]!;
    const rows = nicGroups.map((g) => [g.count, g.speed, g.rdma ?? false]);
    // Just named as different, and nobody has said how yet: each is asked about by itself.
    const fresh = JSON.stringify(rows) === like(c.network);
    const key = JSON.stringify([
      apart ?? (fresh ? node : 0),
      rows,
      portLayout,
      Object.entries(cables ?? {}).sort(),
      jack,
    ]);
    own.set(key, [...(own.get(key) ?? []), node]);
  }
  return [
    ...(shared.length > 0 ? [{ nodes: shared, own: false }] : []),
    ...[...own.values()].map((nodes) => ({ nodes, own: true })),
  ];
}

/** Each server of its own ports by itself; the shared ports once. */
const each = (c: Config, at: PortsOf, edit: (c: Config, node?: number) => Config): Config =>
  at.own ? at.nodes.reduce((x, node) => edit(x, node), c) : edit(c);

const viewOf = (c: Config, node?: number) => (node === undefined ? c : configForNode(c, node));

/** Another assignment of the ports to links and networks. */
export const withLinks = (
  c: Config,
  at: PortsOf,
  edit: (view: Config) => PortLink[] | undefined,
): Config =>
  each(c, at, (x, node) => withPortSettings(x, { portLayout: edit(viewOf(x, node)) }, node));

// --- How many ports, and how fast ------------------------------------------------------------

interface Slot {
  /** As it is called now; null = it is new. */
  ref: string | null;
  speed: NicSpeed;
  rdma: boolean;
}

const slotsOf = (groups: readonly NicGroup[]): Slot[] =>
  groups.flatMap((g, i) =>
    Array.from({ length: g.count }, (_, k) => ({
      ...{ ref: `${i}.${k}`, speed: g.speed, rdma: g.rdma ?? false },
    })),
  );

/** Rows of ports that are alike, as they are kept. */
function rowsOf(slots: readonly Slot[]): Slot[][] {
  const rows: Slot[][] = [];
  for (const s of slots) {
    const row = rows.at(-1);
    const same = row && row[0]!.speed === s.speed && row[0]!.rdma === s.rdma;
    if (same && row.length < MAX_NICS_PER_GROUP) row.push(s);
    else rows.push([s]);
  }
  return rows;
}

/** The same server with these ports, and everything that was said about one of them. */
function withSlots(c: Config, at: PortsOf, slots: readonly Slot[]): Config {
  let rows = rowsOf(slots);
  // Too many rows: the slowest first, so that all that are alike stand together.
  if (rows.length > MAX_NIC_GROUPS)
    rows = rowsOf(slots.toSorted((a, b) => NIC_SPEED_GBPS[a.speed] - NIC_SPEED_GBPS[b.speed] || Number(a.rdma) - Number(b.rdma))); // prettier-ignore
  if (rows.length === 0 || rows.length > MAX_NIC_GROUPS) return c;
  const now = new Map(rows.flatMap((row, g) => row.flatMap((s, p) => (s.ref ? [[s.ref, `${g}.${p}`] as const] : [])))); // prettier-ignore
  const to = (ref: string) => now.get(ref) ?? null;
  const names = (of: readonly (readonly string[] | undefined)[]) =>
    rows.map((row) => {
      const list = row.map((s) => {
        const [g, p] = (s.ref ?? '-1.0').split('.').map(Number) as [number, number];
        return of[g]?.[p] ?? '';
      });
      while (list.at(-1) === '') list.pop();
      return list;
    });
  const groupsOf = (before: readonly NicGroup[]): NicGroup[] => {
    const called = names(before.map((g) => g.names));
    return rows.map((row, i) => ({
      ...{ count: row.length, speed: row[0]!.speed },
      ...(row[0]!.rdma && { rdma: true }),
      ...(called[i]!.length > 0 && { names: called[i]! }),
    }));
  };
  const refs = <T>(all: Record<string, T> | undefined): Record<string, T> | undefined => {
    const left = Object.entries(all ?? {}).flatMap(([r, v]) =>
      to(r) ? [[to(r)!, v] as const] : [],
    );
    return left.length > 0 ? Object.fromEntries(left) : undefined;
  };
  const put = <T extends object>(o: T, patch: Record<string, unknown>): T => {
    const next = { ...o, ...patch };
    for (const [k, v] of Object.entries(patch))
      if (v === undefined) Reflect.deleteProperty(next, k);
    return next;
  };
  const edit = (x: Config, node?: number): Config => {
    const own = node === undefined ? undefined : x.network.nodePorts![String(node)]!;
    const part = own ?? x.network;
    const patch = {
      nicGroups: groupsOf(part.nicGroups),
      portLayout: part.portLayout && layoutWithRefs(part.portLayout, to),
      cables: refs(part.cables),
    };
    const network = own
      ? { ...x.network, nodePorts: { ...x.network.nodePorts, [String(node)]: put(own, patch) } }
      : put(x.network, { ...patch, portSwitch: refs(x.network.portSwitch) });
    let next: Config = { ...x, network };
    if (!own && x.network.nodeNicNames)
      next = {
        ...next,
        network: {
          ...next.network,
          nodeNicNames: Object.fromEntries(
            Object.entries(x.network.nodeNicNames).flatMap(([n, groups]) => {
              const list = names(groups);
              while (list.at(-1)?.length === 0) list.pop();
              return list.length > 0 ? [[n, list]] : [];
            }),
          ),
        },
      };
    for (const n of own ? [node!] : at.nodes) next = mapRefs(next, n, to);
    // As when a row gets another speed: the storage does not lose the fast ports by that.
    const view = viewOf(next, node);
    // What was on ports that are gone runs somewhere else now: there it is placed from now on.
    const lost = part.portLayout?.some((l) => l.roles.length > 0 && !l.ports.some(to));
    const { portLayout } = lost ? { portLayout: explicitLayout(view) } : withStorageKept(viewOf(x, node), view, to).network; // prettier-ignore
    return portLayout ? withPortSettings(next, { portLayout }, node) : next;
  };
  return each(c, at, edit);
}

const groupsAt = (c: Config, at: PortsOf) =>
  at.own ? c.network.nodePorts![String(at.nodes[0])]!.nicGroups : c.network.nicGroups;

export const MAX_SERVER_PORTS = 32;

/** So many ports: more are like the last one; of too many, the last ones go. */
export function withServerPortCount(c: Config, at: PortsOf, count: number): Config {
  const view = at.own ? configForNode(c, at.nodes[0]!) : c;
  let slots = slotsOf(groupsAt(c, at));
  if (count < 1 || count > MAX_SERVER_PORTS) return c;
  const inOrder = () => {
    const nics = namedNics(view, at.own ? at.nodes[0] : undefined).map((n) => `${n.group}.${n.position}`); // prettier-ignore
    return nics.filter((r) => slots.some((s) => s.ref === r));
  };
  while (slots.length > count) {
    const last = inOrder().at(-1);
    slots = slots.filter((s) => s.ref !== last);
  }
  if (slots.length < count) {
    const last = slots.findIndex((s) => s.ref === inOrder().at(-1));
    const more = Array.from({ length: count - slots.length }, () => ({ ...slots[last]!, ref: null })); // prettier-ignore
    slots = [...slots.slice(0, last + 1), ...more, ...slots.slice(last + 1)];
  }
  return withSlots(c, at, slots);
}

/** So many more ports of this speed, beside those there are. */
export function withMoreServerPorts(
  c: Config,
  at: PortsOf,
  speed: NicSpeed,
  count: number,
): Config {
  const slots = slotsOf(groupsAt(c, at));
  if (slots.length + count > MAX_SERVER_PORTS) return c;
  const last = slots.findLastIndex((s) => s.speed === speed);
  const like = slots[last] ?? { speed, rdma: false };
  const more = Array.from({ length: count }, () => ({ ...like, ref: null }));
  const from = last < 0 ? slots.length : last + 1;
  return withSlots(c, at, [...slots.slice(0, from), ...more, ...slots.slice(from)]);
}

/** These ports get another speed, or support RDMA. */
export const withServerPorts = (
  c: Config,
  at: PortsOf,
  refs: readonly string[],
  patch: { speed?: NicSpeed; rdma?: boolean },
): Config =>
  withSlots(
    c,
    at,
    slotsOf(groupsAt(c, at)).map((s) => (refs.includes(s.ref!) ? { ...s, ...patch } : s)),
  );

/** These ports go; one has to be left. */
export function withoutServerPorts(c: Config, at: PortsOf, refs: readonly string[]): Config {
  const left = slotsOf(groupsAt(c, at)).filter((s) => !refs.includes(s.ref!));
  return left.length > 0 ? withSlots(c, at, left) : c;
}

/** The same cable for these ports. */
export const withServerCables = (
  c: Config,
  at: PortsOf,
  refs: readonly string[],
  patch: CableChoice,
): Config =>
  each(c, at, (x, node) => {
    const { cables: all } = viewOf(x, node).network;
    const cables = { ...all };
    for (const r of refs) cables[r] = withCable(cables[r], patch);
    return withPortSettings(x, { cables }, node);
  });

// --- Bonds -----------------------------------------------------------------------------------

/** Why ports cannot become a bond. */
export type NoBond = 'one' | 'already' | 'mesh' | 'bridges' | 'router';

export function bondProblem(cards: readonly PortCard[], refs: readonly string[]): NoBond | null {
  if (refs.length < 2) return 'one';
  const from = cards.filter((c) => c.ports.some((p) => refs.includes(p.ref)));
  if (from.some((c) => c.link === null)) return 'mesh';
  // Its cable would have to go to the switches of the others: nobody has asked for that.
  if (from.some((c) => c.link?.to)) return 'router';
  if (from.length === 1 && from[0]!.ports.length === refs.length) return 'already';
  // A port has one bridge; one that stays with the ports left behind does not count.
  const whole = from.filter((c) => c.ports.every((p) => refs.includes(p.ref)));
  return new Set(whole.flatMap((c) => c.link!.bridge ?? [])).size > 1 ? 'bridges' : null;
}

/** How they would work: both at once, or one as a spare, and why not both. */
export function bondModeFor(
  c: Config,
  ports: readonly PlanNic[],
  node?: number,
): { mode: '802.3ad' | 'active-backup'; because: 'speeds' | 'switches' | null } {
  if (new Set(ports.map((p) => p.gbps)).size > 1)
    return { mode: 'active-backup', because: 'speeds' };
  const able = c.network.switch.lacp8023ad && lacpAcross(c, bondSwitches(c, ports, node));
  return able ? { mode: '802.3ad', because: null } : { mode: 'active-backup', because: 'switches' };
}

const joined = (a: readonly number[] = [], b: readonly number[] = []) =>
  [...new Set([...a, ...b])].sort((x, y) => x - y);

/** The cable of this port goes to the router of the internet line, or to a switch again (null). */
export const withPortTo = (
  view: Config,
  ref: string,
  to: 'router' | null,
): PortLink[] | undefined =>
  settled(
    view,
    explicitLayout(view).map((l) => {
      if (!l.ports.includes(ref)) return l;
      const { to: was, ...rest } = l;
      return to ? { ...rest, to } : was ? rest : l;
    }),
  );

/** These ports work as one from now on; it carries what each of them carried. */
export function createBond(view: Config, refs: readonly string[]): PortLink[] | undefined {
  const plan = planNetwork(view);
  if (bondProblem(portCards(view, plan), refs) !== null) return view.network.portLayout;
  const ports = plan.nics.filter((n) => refs.includes(n.ref));
  let bond: PortLink = { ports: ports.map((p) => p.ref), roles: [] };
  if (new Set(ports.map((p) => p.gbps)).size > 1) bond.bondMode = 'active-backup';
  let first = -1;
  const rest = explicitLayout(view, plan).flatMap((l, i): PortLink[] => {
    const left = l.ports.filter((r) => !refs.includes(r));
    if (left.length === l.ports.length) return [l];
    if (first < 0) first = i;
    // Networks stay with the ports that are left; with none left, they come along.
    if (left.length > 0) return [{ ...l, ports: left }];
    const native = bond.native ?? l.native;
    // Only one VLAN can be the untagged one; the other goes tagged, as its network does.
    const more = typeof l.native === 'number' && l.native !== native ? [l.native] : [];
    const vlans = joined(joined(bond.vlans, l.vlans), more);
    bond = {
      ...bond,
      roles: [...bond.roles, ...l.roles],
      ...(l.bridge && { bridge: l.bridge }),
      ...(native !== undefined && { native }),
      ...(vlans.length > 0 && { vlans }),
      ...((bond.nets || l.nets) && { nets: [...(bond.nets ?? []), ...(l.nets ?? [])] }),
    };
    return [];
  });
  return settled(view, [...rest.slice(0, first), bond, ...rest.slice(first)]);
}

/** Its ports work on their own again; what ran on the bond stays on the first one. */
export const splitBond = (view: Config, ref: string): PortLink[] | undefined =>
  settled(
    view,
    explicitLayout(view).flatMap((l): PortLink[] => {
      if (l.mesh || l.ports.length < 2 || !l.ports.includes(ref)) return [l];
      const first = { ...l, ports: l.ports.slice(0, 1) };
      delete first.bondMode;
      return [first, ...l.ports.slice(1).map((r) => ({ ports: [r], roles: [] }))];
    }),
  );

// --- VLANs -----------------------------------------------------------------------------------

export type VlanKey = number | 'native';

export interface PortVlan {
  vlan: VlanKey;
  /** The networks of the servers in it; empty = one of the VMs, or one nothing here runs in. */
  roles: TrafficRole[];
  /** On these ports. */
  as: 'untagged' | 'tagged' | null;
  /**
   * Why it cannot be taken off: a network of the servers has to run somewhere, and the VMs reach
   * theirs over the bridge that is here.
   */
  fixed: 'network' | 'vms' | null;
  /** The port or bond where the servers' network runs now, when that is another one. */
  at: string | null;
}

/** The networks of the VMs that go over their bridge, by VLAN. */
function vmVlans(c: Config): number[] {
  const { stack, sdn } = c.network;
  if (noVlansAtAll(c)) return [];
  const beside = guestVlans(c).map((v) => v.vlan);
  if (stack === 'sdn') return [...(sdn.zoneType === 'vlan' ? sdn.vnets.map((v) => v.tag) : []), ...beside]; // prettier-ignore
  const main = guestNetwork(c).id;
  return [...(main === null ? [] : [main]), ...beside];
}

const linkWith = (plan: NetworkPlan, ref: string) =>
  plan.links.find((l) => l.members.some((m) => m.ref === ref));

/** What of the plan runs on a link, by VLAN. */
function onLink(c: Config, plan: NetworkPlan, name: string) {
  const own = plan.assignments.filter(
    (a) => a.link === name && a.role !== 'vm' && !a.sharesAddressWith,
  );
  return own.map((a) => ({
    role: a.role,
    vlan: (!noVlansAtAll(c) && c.network.addressing.vlans[a.role].id) || ('native' as const),
    untagged: a.vlan === null,
  }));
}

/** Every VLAN of `known` as it is on the port `ref`, and those that are only there. */
export function serverVlans(
  c: Config,
  plan: NetworkPlan,
  ref: string,
  known: readonly VlanKey[],
): PortVlan[] {
  const link = linkWith(plan, ref);
  if (!link) return [];
  const here = onLink(c, plan, link.name);
  const vms = plan.bridges[0]?.port === link.name ? vmVlans(c) : [];
  const extra = [...(link.vlans ?? []), ...(typeof link.native === 'number' ? [link.native] : [])];
  const own = plan.nets.filter((n) => n.link === link.name).map((n) => n.vlan);
  const open = link.open ? (['native'] as const) : [];
  const all = [...new Set([...known, ...here.map((h) => h.vlan), ...vms, ...own, ...extra, ...open])]; // prettier-ignore
  const usual = all.includes('native') ? (['native'] as const) : [];
  const numbers = all.filter((v) => v !== 'native').sort((a, b) => a - b);
  return [...usual, ...numbers].map((vlan): PortVlan => {
    const mine = here.filter((h) => h.vlan === vlan);
    const elsewhere = plan.links.find((l) => l !== link && onLink(c, plan, l.name).some((h) => h.vlan === vlan)); // prettier-ignore
    const isVm = typeof vlan === 'number' && vms.includes(vlan);
    const isOwn = typeof vlan === 'number' && own.includes(vlan);
    const net = plan.nets.find((n) => n.vlan === vlan && n.link !== link.name);
    const plain = here.some((h) => h.untagged) ? null : link.open ? 'native' : (link.native ?? null); // prettier-ignore
    return {
      vlan,
      roles: mine.map((h) => h.role),
      as: mine.length > 0
        ? mine.some((h) => h.untagged) ? 'untagged' : 'tagged'
        : plain === vlan ? 'untagged'
        : isVm || isOwn || (typeof vlan === 'number' && link.vlans?.includes(vlan)) ? 'tagged' : null, // prettier-ignore
      fixed: mine.length > 0 || isOwn ? 'network' : isVm ? 'vms' : null,
      at: mine.length > 0 || isOwn ? null : (elsewhere?.name ?? net?.link ?? null),
    };
  });
}

/** Why a VLAN cannot be set like that. */
/** The link without this network of `network.serverNets`. */
export function withoutNet(l: PortLink, id: string): PortLink {
  if (!l.nets?.includes(id)) return l;
  const { nets, ...rest } = l;
  const left = nets.filter((x) => x !== id);
  return left.length > 0 ? { ...rest, nets: left } : rest;
}

/** The assignment with this network on the ports with `ref`; on the main bridge none is needed. */
export function withNetOn(view: ProjectConfig, id: string, ref: string): PortLink[] | undefined {
  const plan = planNetwork(view);
  const main = plan.bridges[0]?.port;
  const home = plan.links.find((l) => l.members.some((m) => m.ref === ref))?.name === main;
  return settled(
    view,
    explicitLayout(view, plan).map((l) => {
      const plain = withoutNet(l, id);
      return !home && l.ports.includes(ref) && !l.mesh
        ? { ...plain, nets: [...(plain.nets ?? []), id] }
        : plain;
    }),
  );
}

export type NoVlan =
  /** It would run nowhere. */
  | 'network'
  /** The VMs reach it here. */
  | 'vms'
  /** VMs get their VLAN as a tag. */
  | 'vmsTagged'
  /** A Linux VLAN of the servers is one by its tag. */
  | 'netTagged'
  /** What is untagged here has no number, so it cannot be tagged. */
  | 'noNumber'
  /** The switches know no VLANs. */
  | 'switch';

const with_ = (
  l: PortLink,
  patch: { native?: number | null | undefined; plain?: true | undefined; vlans?: number[] },
) => {
  const next = { ...l, ...patch } as PortLink;
  if (next.native === undefined) delete next.native;
  if (!next.plain || next.native !== null) delete next.plain;
  if (!next.vlans?.length) delete next.vlans;
  return next;
};

/**
 * Puts a VLAN on the port `ref` and those it works with: untagged, tagged, or not at all (null). A
 * network of the servers runs in one place: it moves there.
 */
export function setServerVlan(
  view: Config,
  ref: string,
  vlan: VlanKey,
  as: 'untagged' | 'tagged' | null,
  /** Only where it runs was chosen: on a port with nothing else its tag is as StrataProx has it. */
  moved = false,
): { layout: PortLink[] | undefined } | { no: NoVlan } {
  const plan = planNetwork(view);
  const link = linkWith(plan, ref);
  if (!link) return { layout: view.network.portLayout };
  const list = serverVlans(view, plan, ref, [vlan]);
  const now = list.find((v) => v.vlan === vlan)!;
  const plain = list.find((v) => v.as === 'untagged');
  // What is untagged without a number are the VMs of a bridge: that network is not here yet.
  const others = vlan === 'native' && now.as === 'untagged' && now.roles.length === 0;
  if (now.as === as && !others) return { layout: view.network.portLayout };
  if (!view.network.switch.vlan8021q && as !== null && vlan !== 'native') return { no: 'switch' };
  if (as === null && now.fixed) return { no: now.fixed };
  if (vlan === 'native' && as === 'tagged') return { no: 'noNumber' };
  if (as === 'untagged' && plain?.vlan === 'native' && plain.roles.length > 0)
    return { no: 'noNumber' };
  if (as === 'untagged' && now.fixed === 'vms') return { no: 'vmsTagged' };
  const net = view.network.serverNets?.find((n) => n.vlan === vlan);
  if (net)
    return as === 'untagged' ? { no: 'netTagged' } : { layout: withNetOn(view, net.id, ref) };

  const { vlans } = view.network.addressing;
  /** What moves here: every network of the servers in this VLAN. */
  const roles = plan.assignments
    .filter(
      (a) =>
        a.role !== 'vm' &&
        a.link !== 'mesh' &&
        !a.sharesAddressWith &&
        (vlans[a.role].id ?? 'native') === vlan,
    ) // prettier-ignore
    .flatMap((a) => ROLE_OF[a.role] ?? []);
  const untaggedOn = (l: PortLink) =>
    serverVlans(view, plan, l.ports[0]!, []).find((v) => v.as === 'untagged')?.vlan;
  /** As it is now, so that nothing else changes its tag by the move. */
  const kept = (l: PortLink): number | null => {
    const there = linkWith(plan, l.ports[0]!);
    if (!there) return l.native ?? null;
    const u = untaggedOn(l);
    return typeof u === 'number' ? u : null;
  };
  /** The VMs of its bridge stay untagged, whatever goes tagged beside them. */
  const stays = (l: PortLink) =>
    linkWith(plan, l.ports[0]!)?.open ? { plain: true as const } : { plain: undefined };
  const empty = link.purposes.includes('unused') && link.native === undefined;
  const layout = explicitLayout(view, plan).map((l): PortLink => {
    const mine = l.ports.includes(ref) && !l.mesh;
    if (!mine) {
      if (as === null || !l.roles.some((r) => roles.includes(r))) return l;
      const native = kept(l);
      const left = l.roles.filter((r) => !roles.includes(r));
      const goes = untaggedOn(l) === vlan;
      // The VMs of a bridge go on without a tag once that network is gone.
      if (
        goes &&
        l.native === undefined &&
        linkWith(plan, l.ports[0]!)?.purposes.includes('bridge')
      )
        return with_({ ...l, roles: left }, { native: null, plain: true });
      // One that was alone here gave way to it: it is as before.
      const again = moved && goes && vlan === 'native' && l.native === null && left.length === 1 && !l.bridge && !l.vlans; // prettier-ignore
      return with_({ ...l, roles: left }, { native: again || (native === vlan && left.length === 0) ? undefined : native === vlan ? null : native, ...stays(l) }); // prettier-ignore
    }
    const was = kept(l);
    let extra = (l.vlans ?? []).filter((v) => v !== vlan);
    if (as === null)
      return with_(l, { native: was === vlan ? null : was, ...stays(l), vlans: extra });
    const next = { ...l, roles: [...l.roles.filter((r) => !roles.includes(r)), ...roles] };
    if (moved && empty) return next;
    if (as === 'tagged') {
      if (roles.length === 0 && typeof vlan === 'number') extra = joined(extra, [vlan]);
      return with_(next, { native: was === vlan ? null : was, ...stays(l), vlans: extra });
    }
    // The one that was untagged goes tagged; where nothing runs in it, it is let through.
    if (was !== null && was !== vlan && !list.some((v) => v.vlan === was && v.roles.length > 0))
      extra = joined(extra, [was]);
    // Without a number nothing has to be written down, as long as nothing else was untagged.
    if (moved && vlan === 'native' && was === null) return with_(next, { native: l.native, vlans: extra }); // prettier-ignore
    return with_(next, { native: typeof vlan === 'number' ? vlan : null, vlans: extra });
  });
  return { layout: settled(view, layout) };
}

/** Everything is tagged: the VLAN that was untagged goes tagged as well. */
export function withoutDefaultVlan(
  view: Config,
  ref: string,
): { layout: PortLink[] | undefined } | { no: NoVlan } {
  const plain = serverVlans(view, planNetwork(view), ref, []).find((v) => v.as === 'untagged');
  if (!plain) return { layout: view.network.portLayout };
  // Only the VMs of a bridge are in it: nothing says from now on where they go.
  if (plain.vlan === 'native' && plain.roles.length === 0)
    return {
      layout: explicitLayout(view).map((l) =>
        l.ports.includes(ref) ? with_(l, { native: null, plain: undefined }) : l,
      ),
    };
  return setServerVlan(view, ref, plain.vlan, 'tagged');
}

/**
 * Ports are numbered from the slowest to the fastest, so another speed for one gives others new
 * names too. Which are called otherwise after an edit that keeps their number. Pure.
 */
export function portsRenamed(
  before: Config,
  after: Config,
  at: PortsOf,
): { from: string; to: string }[] {
  const names = (c: Config) => {
    const view = at.own ? configForNode(c, at.nodes[0]!) : c;
    const byRef = new Map(planNetwork(view).nics.map((n) => [n.ref, n.name]));
    return slotsOf(groupsAt(c, at)).map((s) => byRef.get(s.ref!) ?? '');
  };
  const [was, is] = [names(before), names(after)];
  if (was.length !== is.length) return [];
  return was.flatMap((from, i) => (from && is[i] && from !== is[i] ? [{ from, to: is[i] }] : []));
}
