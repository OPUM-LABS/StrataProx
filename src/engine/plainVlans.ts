// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { MESSAGES } from '../i18n/messages.ts';
import type { Locale } from '../i18n/types.ts';
import { allNodes } from './networkRenderer.ts';
import { switchCabling, uplinksOf } from './switchFailure.ts';
import { linkVlans } from './switchPortPlan.ts';
import { configForNode } from '../model/nicNames.ts';
import type { PortLink, ProjectConfig, TrafficRole } from '../model/schema.ts';
import {
  planForNode,
  planNetwork,
  type Link,
  type NetworkPlan,
  type RoleAssignment,
} from './networkGenerator.ts';
import { withFreeVlan, withVlan } from './networks.ts';
import { explicitLayout, settled } from './portPlan.ts';
import { portSets, setServerVlan, withLinks, type PortsOf } from './serverPorts.ts';

/**
 * The number of a network that goes untagged: the switch gives it to the port, and the server knows
 * nothing of it. It is written down for whoever sets up the switch; the files of the servers stay
 * as they are. Pure.
 */

type Config = ProjectConfig;

interface View {
  at: PortsOf;
  config: Config;
  plan: NetworkPlan;
}
const views = (c: Config): View[] => {
  const base = planNetwork(c);
  return portSets(c).map((at) => ({
    at,
    config: at.own ? configForNode(c, at.nodes[0]!) : c,
    plan: planForNode(c, at.nodes[0]!, base),
  }));
};
/** The network of a role on the ports of a server; none where it is in that of another one. */
const own = (plan: NetworkPlan, role: TrafficRole): RoleAssignment | undefined =>
  plan.assignments.find((a) => a.role === role && !a.sharesAddressWith && a.link !== 'mesh');
const linkOf = (plan: NetworkPlan, a: RoleAssignment | undefined): Link | undefined =>
  plan.links.find((l) => l.name === a?.link);

/** Who gives the packets of a network their number. */
export type TaggedBy = 'server' | 'switch';

/**
 * Who does it for this network; null = not the same on every server, undefined = nobody has to:
 * it has no number, or is on no port of a switch.
 */
export function taggedBy(c: Config, role: TrafficRole): TaggedBy | null | undefined {
  if (role === 'vm' || c.network.addressing.vlans[role].id === null) return undefined;
  if (!c.network.switch.vlan8021q) return undefined;
  const found = views(c).flatMap(({ plan }) => {
    const a = own(plan, role);
    return a ? [a.vlan === null ? ('switch' as const) : ('server' as const)] : [];
  });
  const [first] = found;
  return first && found.every((x) => x === first) ? first : found.length > 0 ? null : undefined;
}

/** Another number for a network, or none. Where it goes untagged it goes on so: only the switch knows. */
export function withNumber(c: Config, role: TrafficRole, id: number | null): Config {
  const next = withVlan(c, role, { id });
  if (role === 'vm' || !c.network.switch.vlan8021q) return next;
  // Without a number it goes untagged, so what was untagged beside it gets its tag.
  if (id === null) return aloneUntagged(next, role);
  return views(c).reduce((x, { at, plan }) => {
    const a = own(plan, role);
    const ref = linkOf(plan, a)?.members[0]?.ref;
    if (!a || a.vlan !== null || !ref) return x;
    return withLinks(x, at, (view) => {
      const now = planNetwork(view);
      if (own(now, role)?.vlan === null) return view.network.portLayout;
      return settled(view, explicitLayout(view, now).map((l) => (l.ports.includes(ref) ? numbered(l, id) : l))); // prettier-ignore
    });
  }, next);
}

/** Nothing else is untagged on the ports of this network, where that would make them one. */
export const aloneUntagged = (c: Config, role: TrafficRole): Config =>
  portSets(c).reduce((x, at) => {
    const view = at.own ? configForNode(x, at.nodes[0]!) : x;
    const plan = planForNode(x, at.nodes[0]!, planNetwork(x));
    const mixed = plan.assignments.find((a) => a.link !== 'mesh' && (a.role === role ? a.sharesAddressWith : a.sharesAddressWith === role) && !view.network.addressing.uses?.[a.role]); // prettier-ignore
    const ref = plan.links.find((l) => l.name === mixed?.link)?.members[0]?.ref;
    if (!ref) return x;
    return withLinks(
      x,
      at,
      (v) =>
      settled(v, explicitLayout(v).map((l) => (l.ports.includes(ref) && typeof l.native === 'number' ? { ...l, native: null } : l))), // prettier-ignore
    );
  }, c);

/** A VLAN of its own for a network that was in one with another, tag and all. */
export const withOwnVlan = (c: Config, role: TrafficRole): Config =>
  aloneUntagged(withFreeVlan(c, role), role);

const numbered = (l: PortLink, native: number): PortLink => {
  const { vlans, ...rest } = l;
  delete rest.plain;
  const left = vlans?.filter((v) => v !== native) ?? [];
  return { ...rest, native, ...(left.length > 0 && { vlans: left }) };
};

/** The server sets the tag of this network from now on, or the switch does. */
export const withTaggedBy = (c: Config, role: TrafficRole, by: TaggedBy): Config => {
  const { id } = c.network.addressing.vlans[role];
  if (id === null) return c;
  return views(c).reduce((x, { at, plan }) => {
    const ref = linkOf(plan, own(plan, role))?.members[0]?.ref;
    if (!ref) return x;
    return withLinks(x, at, (view) => {
      const r = setServerVlan(view, ref, id, by === 'switch' ? 'untagged' : 'tagged');
      return 'no' in r ? view.network.portLayout : r.layout;
    });
  }, c);
};

/**
 * What else goes untagged on its ports, as only one network can: with a number it gets a tag then,
 * without one it has to stay.
 */
export function untaggedBeside(
  c: Config,
  role: TrafficRole,
): { role: TrafficRole; stays: boolean } | null {
  for (const { plan } of views(c)) {
    const mine = own(plan, role);
    const other = plan.assignments.find((a) => a.link === mine?.link && a.role !== role && a.role !== 'vm' && a.vlan === null && !a.sharesAddressWith); // prettier-ignore
    if (other)
      return { role: other.role, stays: c.network.addressing.vlans[other.role].id === null };
  }
  return null;
}

/**
 * The number of what the VMs on a further bridge send without a tag. `role`: a network of the
 * servers is untagged on that port, so it is that one's.
 */
export function bridgeNumber(
  c: Config,
  name: string,
): { vlan: number | null; role: TrafficRole | null } | null {
  let found: { vlan: number | null; role: TrafficRole | null } | null = null;
  for (const { plan } of views(c)) {
    const link = plan.links.find((l) => l.bridge === name);
    if (!link) continue;
    const role = plan.assignments.find((a) => a.link === link.name && a.role !== 'vm' && a.vlan === null && !a.sharesAddressWith)?.role; // prettier-ignore
    if (role) return { vlan: c.network.addressing.vlans[role].id, role };
    found ??= { vlan: link.native ?? null, role: null };
  }
  return c.network.switch.vlan8021q ? found : null;
}

/** null = it has none that anybody knows. */
export const withBridgeNumber = (c: Config, name: string, vlan: number | null): Config =>
  views(c).reduce((x, { at, plan }) => {
    const link = plan.links.find((l) => l.bridge === name);
    if (!link || plan.assignments.some((a) => a.link === link.name && a.vlan === null)) return x;
    const { ref } = link.members[0]!;
    return withLinks(x, at, (view) =>
      settled(
        view,
        explicitLayout(view).map((l): PortLink => {
          if (!l.ports.includes(ref)) return l;
          return vlan === null ? { ...l, native: null, plain: true } : numbered(l, vlan);
        }),
      ),
    );
  }, c);

/** The number of a network, whoever sets its tag; null = it has none, or meets no switch. */
export const numberOf = (c: Config, a: RoleAssignment): number | null =>
  a.vlan ??
  (a.role === 'vm' || a.vnet || a.link === 'mesh' || !c.network.switch.vlan8021q
    ? null
    : c.network.addressing.vlans[a.sharesAddressWith ?? a.role].id);

/**
 * Networks that go untagged to the same switches without anybody having said a number: there they
 * are one. Empty = at most one of them.
 */
export function plainTogether(c: Config, base: NetworkPlan, locale: Locale): string[] {
  if (!c.network.switch.vlan8021q) return [];
  const label = MESSAGES[locale].common.labels.trafficRole;
  /** The two the servers are on are joined; further ones stand for themselves. */
  const at = new Map<number, Set<string>>();
  // One of each kind of server, and those whose cables go elsewhere.
  const picked = new Set(Object.keys(c.network.nodeSwitches ?? {}).map(Number));
  const nodes = new Set([...portSets(c).map((x) => x.nodes[0]!), ...allNodes(c).map((n) => n.index).filter((n) => picked.has(n))]); // prettier-ignore
  for (const index of nodes) {
    const config = configForNode(c, index);
    const plan = planForNode(c, index, base);
    const cabling = switchCabling(c, plan, index);
    for (const link of uplinksOf(plan)) {
      if (linkVlans(config, plan, link).untagged !== 'native') continue;
      const roles = plan.assignments.filter((a) => a.link === link.name && a.role !== 'vm' && a.vlan === null && !a.sharesAddressWith); // prettier-ignore
      const names = roles.length > 0 ? roles.map((a) => label[a.role]) : link.bridge ? [link.bridge] : []; // prettier-ignore
      for (const sw of cabling[link.name] ?? []) {
        const on = Math.max(1, sw);
        at.set(on, new Set([...(at.get(on) ?? []), ...names]));
      }
    }
  }
  return [...new Set([...at.values()].filter((x) => x.size > 1).flatMap((x) => [...x]))];
}
