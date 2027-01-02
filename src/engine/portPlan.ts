// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { switchCabling } from './switchFailure.ts';
import { NIC_SPEED_GBPS } from '../model/derive.ts';
import type { PortLink, PortRole, ProjectConfig, TrafficRole } from '../model/schema.ts';
import {
  NETWORK_OF,
  planNetwork,
  type Link,
  type NetworkPlan,
  type PlanNic,
} from './networkGenerator.ts';
import { networkRows } from './networks.ts';

/**
 * The picture of a server's ports with the networks on them, and what moving a network or a port
 * makes of the assignment (`network.portLayout`). As long as the result is what StrataProx would
 * choose itself, there is no assignment of the user's own. Pure.
 */

export interface PortCard {
  /** Its first port, which names the card for the moves. */
  ref: string;
  /** Ports that work together, or the one there is. */
  ports: PlanNic[];
  /** Null for the cables between the servers. */
  link: Link | null;
  /** Networks on it; one of a full mesh can be bound to its cables. */
  networks: {
    role: TrafficRole;
    movable: boolean;
    /** As long as it has no place of its own, it is in the network of this one. */
    inside?: TrafficRole;
  }[];
  /** Traffic without a network of its own, and whose it uses. */
  along: { role: TrafficRole; with: TrafficRole }[];
}

export const ROLE_OF = Object.fromEntries(
  Object.entries(NETWORK_OF).map(([port, network]) => [network, port]),
) as Partial<Record<TrafficRole, PortRole>>;

/** The ports of a server, the first one first, with everything on them. */
export function portCards(
  config: ProjectConfig,
  plan: NetworkPlan = planNetwork(config),
): PortCard[] {
  const order = new Map(plan.nics.map((n, i) => [n.ref, i]));
  const at = (nics: readonly PlanNic[]) => Math.min(...nics.map((n) => order.get(n.ref) ?? 0));
  const cards: PortCard[] = plan.links.map((link) => ({
    ...{ ref: link.members[0]!.ref, ports: link.members, link, networks: [], along: [] },
  }));
  cards.sort((a, b) => at(a.ports) - at(b.ports));
  if (plan.mesh) {
    const ports = plan.nics.filter((n) => plan.mesh!.ports.includes(n.name));
    cards.push({ ...{ ref: ports[0]!.ref, ports, link: null, networks: [], along: [] } });
  }
  const cardOf = (link: string | null | undefined) =>
    cards.find((c) =>
      link === 'mesh' ? c.link === null : c.link !== null && c.link.name === link,
    );
  const linkOf = (role: TrafficRole): string | undefined =>
    plan.assignments.find((a) => a.role === role)?.link ??
    plan.merged.flatMap((m) => (m.role === role ? (linkOf(m.into) ?? []) : []))[0];
  const bridge = plan.bridges[0]?.port;
  for (const row of networkRows(config, plan)) {
    const { role } = row;
    if (role === 'vm') {
      // The bridge of the guests, also when they are in the network of the servers.
      cardOf(bridge)?.networks.push({ role, movable: true });
      continue;
    }
    if (row.kind === 'none' || row.kind === 'vnets') continue;
    if (row.kind === 'shared' && row.because === 'chosen') {
      cardOf(linkOf(role) ?? linkOf(row.with))?.along.push({ role, with: row.with });
      continue;
    }
    const link = linkOf(role) ?? (row.kind === 'shared' ? linkOf(row.with) : row.link);
    // Only the migration can leave the cables between the servers.
    const movable = link !== 'mesh' || (role === 'migration' && role !== plan.mesh?.role);
    const inside = row.kind === 'shared' ? { inside: row.with } : {};
    cardOf(link)?.networks.push({ role, movable, ...inside });
  }
  return cards;
}

/** The assignment as it is now, with every network named, so that nothing moves by itself. */
export function explicitLayout(
  config: ProjectConfig,
  plan: NetworkPlan = planNetwork(config),
): PortLink[] {
  const given = config.network.portLayout ?? [];
  const own = new Set(plan.assignments.filter((a) => !a.sharesAddressWith).map((a) => a.role));
  const merged = new Set(plan.merged.map((m) => m.role));
  const cards = portCards(config, plan);
  // In the order of the plan, which numbers the bonds.
  const links = plan.links.map((l) => cards.find((c) => c.link === l)!);
  return [...links, ...cards.filter((c) => c.link === null)].map((c): PortLink => {
    const ports = c.ports.map((p) => p.ref);
    if (c.link === null) return { ports, roles: [], mesh: true };
    const mine = given.find((g) => !g.mesh && g.ports.some((p) => ports.includes(p)));
    const mode = mine?.bondMode;
    return {
      ports,
      roles: c.networks.flatMap(({ role }) =>
        // Ceph's inner network without a port of its own is none yet.
        role === 'vm' || own.has(role) || merged.has(role) ? (ROLE_OF[role] ?? []) : [],
      ),
      ...(mode ? { bondMode: mode } : {}),
      ...(c.link.purposes.includes('bridge') ? { bridge: c.link.bridge! } : {}),
      ...(mine?.native !== undefined && { native: mine.native }),
      ...(mine?.plain && { plain: true }),
      ...(c.link.to && { to: c.link.to }),
      ...(mine?.vlans && { vlans: mine.vlans }),
      ...(mine?.nets && { nets: mine.nets }),
    };
  });
}

export const withLayout = (c: ProjectConfig, layout: PortLink[] | undefined): ProjectConfig => {
  const network = { ...c.network };
  if (layout) network.portLayout = layout;
  else delete network.portLayout;
  return { ...c, network };
};

/** As StrataProx arranges the ports: the fastest ones are for the storage. */
export function withAutoPorts(c: ProjectConfig): ProjectConfig {
  const plain = withLayout(c, undefined);
  return { ...plain, network: { ...plain.network, storageFirst: true } };
}

/** The untagged VLAN of a link where it is none of the networks there. */
const outside = (p: NetworkPlan, l: Link): number | 'open' | null =>
  l.open
    ? 'open'
    : p.assignments.some((a) => a.link === l.name && a.vlan === null && !a.vnet)
      ? null
      : (l.native ?? null);

/** What two assignments come to on the servers: links, addresses and cables. */
const outcome = (p: NetworkPlan) =>
  JSON.stringify([
    p.links.map((l) => [l.name, l.members.map((m) => m.ref), l.bondMode, l.bridge, l.mtu, l.vlans, outside(p, l), l.to]).sort(), // prettier-ignore
    p.assignments.map((a) => [a.role, a.iface, a.vlan, a.subnet, a.sharesAddressWith, a.vnet]),
    p.mesh?.ports,
    p.nets.map((n) => [n.id, n.iface]),
  ]);

/**
 * Whether two assignments are the same for the servers: that somebody has written down which VLAN the
 * switch gives the VMs of a bridge changes nothing on them.
 */
export function sameOnServers(
  c: ProjectConfig,
  a: PortLink[] | undefined,
  b: PortLink[] | undefined,
): boolean {
  // prettier-ignore
  const [x, y] = [a, b].map((l) => planNetwork(withLayout(c, l))) as [NetworkPlan, NetworkPlan];
  const known = (p: NetworkPlan, other: NetworkPlan): NetworkPlan => ({
    ...p,
    links: p.links.map((l) => {
      if (!l.open) return l;
      const now = other.links.find((o) => o.bridge === l.bridge && o.name === l.name);
      if (typeof now?.native !== 'number') return l;
      const next = { ...l, native: now.native };
      delete next.open;
      return next;
    }),
  });
  return outcome(known(x, y)) === outcome(known(y, x));
}

/** Whether two assignments of the ports make the same plan. */
export const samePorts = (
  c: ProjectConfig,
  a: PortLink[] | undefined,
  b: PortLink[] | undefined,
): boolean => outcome(planNetwork(withLayout(c, a))) === outcome(planNetwork(withLayout(c, b)));

/** Whether two designs come to the same ports, links and networks on the servers. */
export const sameOutcome = (a: ProjectConfig, b: ProjectConfig): boolean =>
  outcome(planNetwork(a)) === outcome(planNetwork(b));

/** Nothing of the user's own when it is what StrataProx chooses anyway. */
export const settled = (c: ProjectConfig, layout: PortLink[]): PortLink[] | undefined =>
  samePorts(c, layout, undefined) ? undefined : layout;

/** Puts a network on the ports with `to` in them, or on the cables between the servers. */
export function moveNetwork(
  c: ProjectConfig,
  role: TrafficRole,
  to: string,
): PortLink[] | undefined {
  const port = ROLE_OF[role];
  const layout = explicitLayout(c);
  if (!port) return c.network.portLayout;
  return settled(
    c,
    layout.map((l) => {
      const roles = l.roles.filter((r) => r !== port);
      return { ...l, roles: l.ports.includes(to) && !l.mesh ? [...roles, port] : roles };
    }),
  );
}

/**
 * The management network on ports that go to more than one switch, so that no single switch, and no
 * room, takes it away from every server. Null when it is so, or no such ports are free for it.
 */
export function managementOnBoth(c: ProjectConfig): ProjectConfig | null {
  if (c.network.nodePorts) return null;
  const plan = planNetwork(c);
  const cabling = switchCabling(c, plan);
  const wide = (name: string | undefined) => new Set(name ? cabling[name] : []).size > 1;
  if (wide(plan.assignments.find((a) => a.role === 'management')?.link)) return null;
  const [best] = plan.links
    .filter(
      (l) => wide(l.name) && !l.purposes.includes('corosync') && !l.purposes.includes('storage'),
    ) // prettier-ignore
    .sort((x, y) => y.gbps - x.gbps);
  const port = best?.members[0]?.ref;
  return port ? withLayout(c, moveNetwork(c, 'management', port)) : null;
}

/**
 * The management network, and with it the backups, on the fastest ports that carry no Corosync.
 * Null when it is there already or nothing is faster.
 */
export function managementOnFast(c: ProjectConfig): ProjectConfig | null {
  if (c.network.nodePorts) return null;
  const plan = planNetwork(c);
  const at = plan.assignments.find((a) => a.role === 'management')?.link;
  const now = plan.links.find((l) => l.name === at);
  const [best] = plan.links
    .filter((l) => !l.purposes.includes('corosync') && !l.purposes.includes('storage'))
    .sort((a, b) => b.gbps - a.gbps);
  const port = best?.members[0]?.ref;
  if (!now || !best || !port || best.gbps <= now.gbps) return null;
  return withLayout(c, moveNetwork(c, 'management', port));
}

/**
 * Puts port `ref` to the ports with `to` in them; null = on its own. A network whose last port
 * leaves goes along.
 */
export function movePort(c: ProjectConfig, ref: string, to: string | null): PortLink[] | undefined {
  const layout = explicitLayout(c);
  const from = layout.find((l) => l.ports.includes(ref));
  const target = to === null ? undefined : layout.find((l) => l.ports.includes(to));
  if (!from || from === target || (to === null && from.ports.length === 1))
    return c.network.portLayout;
  const last = from.ports.length === 1;
  const next = layout.flatMap((l): PortLink[] => {
    if (l === from) return last ? [] : [{ ...l, ports: l.ports.filter((p) => p !== ref) }];
    const bridge = l.bridge ?? (last && !l.mesh ? from.bridge : undefined);
    if (l === target)
      return [
        {
          ...l,
          ports: [...l.ports, ref],
          roles: last && !l.mesh ? [...l.roles, ...from.roles] : l.roles,
          ...(last && from.nets && { nets: [...(l.nets ?? []), ...from.nets] }),
          ...(bridge ? { bridge } : {}),
        },
      ];
    return [l];
  });
  return settled(c, target ? next : [...next, { ports: [ref], roles: [] }]);
}

/** How a pair works: both ports at once, or one as a spare. */
export function pairMode(
  c: ProjectConfig,
  ref: string,
  bondMode: NonNullable<PortLink['bondMode']>,
): PortLink[] | undefined {
  return settled(
    c,
    explicitLayout(c).map((l) => (l.ports.includes(ref) ? { ...l, bondMode } : l)),
  );
}

const HEAVY: ReadonlySet<TrafficRole> = new Set([
  ...(['vm', 'storage', 'cephPublic', 'cephCluster', 'migration'] as const),
]);

/** What can fill the ports of every Corosync link; empty when one of them is quiet. */
export function besideCorosync(plan: NetworkPlan): TrafficRole[] {
  const rings = plan.assignments.flatMap((a) =>
    a.role === 'corosync0' || a.role === 'corosync1' ? [a.link] : [],
  );
  const beside = [...new Set(rings)].map((link) => [
    ...plan.assignments.flatMap((a) => (a.link === link && HEAVY.has(a.role) ? [a.role] : [])),
    // The bridge of the guests, whose networks can be named elsewhere.
    ...(plan.bridges.some((b) => b.port === link) ? (['vm'] as const) : []),
  ]);
  return beside.some((b) => b.length === 0) ? [] : [...new Set(beside.flat())];
}

/** The same for ports arranged by hand, when StrataProx would keep Corosync apart from it. */
export function movedToCorosync(c: ProjectConfig, plan: NetworkPlan): TrafficRole[] {
  if (!c.network.portLayout || !plan.derived.isCluster) return [];
  const beside = besideCorosync(plan);
  return besideCorosync(planNetwork(withLayout(c, undefined))).length === 0 ? beside : [];
}

/** Whether a port carries Corosync and nothing else. */
export const corosyncAlone = (plan: NetworkPlan, link: string): boolean => {
  const here = plan.assignments.filter((a) => a.link === link);
  return (
    here.length > 0 &&
    here.every((a) => a.role === 'corosync0' || a.role === 'corosync1') &&
    !plan.bridges.some((b) => b.port === link)
  );
};

/** Whether a port can still go to the cables between the servers: each needs one per neighbour. */
export const meshHasRoom = (c: ProjectConfig, plan: NetworkPlan): boolean =>
  plan.derived.isFullMesh &&
  (c.network.portLayout?.find((l) => l.mesh)?.ports.length ?? plan.mesh?.ports.length ?? 0) <
    plan.derived.nodeCount - 1;

/** The same assignment after its ports got other references. */
export const layoutWithRefs = (
  layout: readonly PortLink[],
  now: (ref: string) => string | null,
): PortLink[] =>
  layout.flatMap((l) => {
    const ports = l.ports.flatMap((r) => now(r) ?? []);
    return ports.length > 0 ? [{ ...l, ports }] : [];
  });

/** Networks that slow every guest down when they get less than the guests themselves. */
const STORAGE: readonly TrafficRole[] = ['storage', 'storage2', 'cephPublic', 'cephCluster'];

/**
 * After the ports of a row got another speed: the networks stay on the ports they were on when the
 * storage would otherwise lose the faster ones to the guests. Whoever makes the ports of the
 * storage faster wants it to be faster.
 */
export function withStorageKept(
  before: ProjectConfig,
  after: ProjectConfig,
  /** What a port of before is called now, when rows were split; null = it is gone. */
  now: (ref: string) => string | null = (ref) => ref,
): ProjectConfig {
  if (before.network.portLayout || after.network.portLayout) return after;
  const [was, is] = [planNetwork(before), planNetwork(after)];
  const link = (p: NetworkPlan, role: TrafficRole) => {
    const at = p.assignments.find((a) => a.role === role)?.link;
    return p.links.find((l) => l.name === at);
  };
  const refs = (l: Link | undefined) => l?.members.map((m) => m.ref).join() ?? '';
  const lost = STORAGE.some((role) => {
    const [old, next, guests] = [link(was, role), link(is, role), link(is, 'vm')];
    if (!old || !next || !guests) return false;
    const there = old.members.map((m) => now(m.ref)).join();
    return there !== refs(next) && next.gbps < guests.gbps && there === refs(guests);
  });
  return lost ? withLayout(after, layoutWithRefs(explicitLayout(before, was), now)) : after;
}

/**
 * The storage networks and the guests change places, where the guests have the faster ports. Null
 * when they have not, or servers have ports of their own: there it is decided by hand.
 */
export function withFastStorage(c: ProjectConfig): ProjectConfig | null {
  if (c.network.nodePorts) return null;
  const plan = planNetwork(c);
  const at = (role: TrafficRole) => plan.assignments.find((a) => a.role === role)?.link;
  const linkOf = (name: string | undefined) => plan.links.find((l) => l.name === name);
  const guests = linkOf(at('vm') ?? plan.bridges[0]?.port);
  const storage = linkOf(at('cephPublic') ?? at('storage'));
  if (!guests || !storage || guests === storage) return null;
  if (NIC_SPEED_GBPS[guests.members[0]!.speed] <= NIC_SPEED_GBPS[storage.members[0]!.speed])
    return null;
  const layout = explicitLayout(c, plan);
  const has = (l: PortLink, link: Link) => l.ports.includes(link.members[0]!.ref);
  const [a, b] = [guests, storage].map((x) => layout.find((l) => has(l, x)));
  if (!a || !b) return null;
  // Only the networks change places; ports, bonds and bridges stay.
  const mine = STORAGE.flatMap((r) => ROLE_OF[r] ?? []);
  const isHeavy = (r: PortLink['roles'][number]) => mine.includes(r) || r === ROLE_OF.migration;
  const swapped = layout.map((l): PortLink => {
    if (l === a) return { ...l, roles: b.roles.filter(isHeavy) };
    if (l === b) return { ...l, roles: [...b.roles.filter((r) => !isHeavy(r)), ...a.roles] };
    return l;
  });
  return withLayout(c, swapped);
}
