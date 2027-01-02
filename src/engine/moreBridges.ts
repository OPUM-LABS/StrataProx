// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { hostIp, networkCidr, parseCidr } from '../lib/ipv4.ts';
import type { Guest } from '../model/guests.ts';
import { configForNode, namedNics, withPortSettings } from '../model/nicNames.ts';
import {
  BridgeNameSchema,
  MAX_MORE_BRIDGES,
  type MoreBridge,
  type PortLink,
  type ProjectConfig,
} from '../model/schema.ts';
import type { ServerFacts, ServerIface } from '../model/serverFacts.ts';
import { mainBridge } from './mainBridge.ts';
import { nodeInfo } from './networkRenderer.ts';
import { explicitLayout } from './portPlan.ts';
import { bridgeKey } from './router.ts';

/**
 * Bridges for guests beside the main one, e.g. for the WAN on a port of its own, or an internal
 * one without a port. `network.bridges` has their names; the port they are on is said by the
 * assignment of the ports (`bridge` of a link), as it can be another one on each server. Pure.
 */

export const moreBridges = (c: ProjectConfig): MoreBridge[] => c.network.bridges ?? [];

/** Whether another bridge or network has this name; `VMBR1` beside `vmbr1` only causes mistakes. */
export const bridgeNameTaken = (c: ProjectConfig, name: string, except?: string): boolean =>
  name !== except &&
  [
    mainBridge(c),
    ...moreBridges(c).map((b) => b.name),
    ...(c.network.stack === 'sdn' ? c.network.sdn.vnets.map((v) => v.id) : []),
  ].some((x) => x !== except && x.toLowerCase() === name.toLowerCase());

function withBridges(c: ProjectConfig, bridges: MoreBridge[]): ProjectConfig {
  const network = { ...c.network, bridges };
  if (bridges.length === 0) Reflect.deleteProperty(network, 'bridges');
  return { ...c, network };
}

/** Every assignment of ports there is, the shared one and those of single servers. */
function mapLayouts(c: ProjectConfig, map: (l: PortLink) => PortLink): ProjectConfig {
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

const without = (l: PortLink): PortLink => {
  const next = { ...l };
  delete next.bridge;
  return next;
};

/** The next free vmbr1, vmbr2 … */
export function addBridge(c: ProjectConfig): ProjectConfig {
  let n = 1;
  while (bridgeNameTaken(c, `vmbr${n}`)) n++;
  const all = moreBridges(c);
  if (all.length >= MAX_MORE_BRIDGES) return c;
  return withBridges(c, [...all, { name: `vmbr${n}`, note: '', vlanAware: false, subnet: '' }]);
}

/** Who routes it is said by its name; null = it is gone. */
function withRouteOf(c: ProjectConfig, from: string, to: string | null): ProjectConfig {
  const { router } = c.network;
  const way = router?.routes?.[bridgeKey(from)];
  if (!router || !way) return c;
  const routes = { ...router.routes };
  delete routes[bridgeKey(from)];
  if (to !== null) routes[bridgeKey(to)] = way;
  return { ...c, network: { ...c.network, router: { ...router, routes } } };
}

export function changeBridge(
  c: ProjectConfig,
  name: string,
  patch: Partial<MoreBridge>,
): ProjectConfig {
  if (patch.name && bridgeNameTaken(c, patch.name, name)) return c;
  const next = withBridges(
    c,
    moreBridges(c).map((b) => (b.name === name ? { ...b, ...patch } : b)),
  );
  return patch.name === undefined || patch.name === name
    ? next
    : withRouteOf(
        mapLayouts(next, (l) => (l.bridge === name ? { ...l, bridge: patch.name! } : l)),
        name,
        patch.name,
      );
}

export const removeBridge = (before: ProjectConfig, name: string): ProjectConfig => {
  const c = withRouteOf(before, name, null);
  return mapLayouts(
    withBridges(
      c,
      moreBridges(c).filter((b) => b.name !== name),
    ),
    (l) => (l.bridge === name ? without(l) : l),
  );
};

/** Puts a bridge on the ports with `to` in them; null = on none, so it is only inside the server. */
export function moveBridge(
  c: ProjectConfig,
  name: string,
  to: string | null,
  /** Where this server has ports of its own, only there. */
  node?: number,
): ProjectConfig {
  const layout = explicitLayout(node === undefined ? c : configForNode(c, node));
  const from = layout.find((l) => l.bridge === name);
  const target = to === null ? undefined : layout.find((l) => l.ports.includes(to));
  /** The Linux VLANs on it go along. */
  const nets = target && from !== target ? (from?.nets ?? []) : [];
  const portLayout = layout.map((l): PortLink => {
    if (l === target)
      return { ...l, bridge: name, ...(nets.length > 0 && { nets: [...(l.nets ?? []), ...nets] }) };
    if (l !== from) return l;
    const next = without(l);
    if (nets.length > 0) delete next.nets;
    return next;
  });
  return withPortSettings(c, { portLayout }, node);
}

/** The guests on a bridge once it has another name, also those in a VLAN on it. */
export function guestsRenamed(guests: Guest[], from: string, to: string): Guest[] {
  const moved = (id: string) =>
    id === from ? to : id.startsWith(`${from} VLAN `) ? `${to}${id.slice(from.length)}` : id;
  return guests.map((g) => ({
    ...g,
    network: moved(g.network),
    nets: g.nets.map((n) => ({ ...n, network: moved(n.network) })),
  }));
}

/** The network in which every server has its own number, as this address says; '' = none. */
export function subnetFrom(address: string | undefined, hostId: number): string {
  const parsed = address ? parseCidr(address) : null;
  if (!address || !parsed || Number(address.split('/')[1]) > 30) return '';
  const subnet = networkCidr(address);
  return hostIp(subnet, hostId) === address.split('/')[0] ? subnet : '';
}

/** Bridges of a server that guests can use and the design does not have. */
export function unplannedBridges(c: ProjectConfig, ifaces: readonly ServerIface[]): ServerIface[] {
  const vnets = new Set(c.network.stack === 'sdn' ? c.network.sdn.vnets.map((v) => v.id) : []);
  return ifaces.filter(
    (i) =>
      i.kind === 'bridge' &&
      !vnets.has(i.name) &&
      !bridgeNameTaken(c, i.name) &&
      BridgeNameSchema.safeParse(i.name).success &&
      // The network of an SDN zone the design does not hold is a bridge too, on no port itself.
      (/^vmbr\d+$/.test(i.name) ||
        ifaces.some((p) => p.master === i.name && (p.kind === 'nic' || p.kind === 'bond'))),
  );
}

/** The design with the bridges of this server that it does not have, on the ports they are on. */
export function withServerBridges(
  config: ProjectConfig,
  node: number,
  facts: ServerFacts,
): ProjectConfig {
  const ifaces = facts.live?.ifaces ?? [];
  const { hostId } = nodeInfo(config, node);
  const room = MAX_MORE_BRIDGES - moreBridges(config).length;
  const found = unplannedBridges(config, ifaces)
    .slice(0, room)
    .map(({ name, addrs }) => ({
      ...{ name, note: '', vlanAware: false },
      subnet: subnetFrom(addrs[0], hostId),
    }));
  const next = found.length > 0 ? withBridges(config, [...moreBridges(config), ...found]) : config;
  // The ports, by the names they have on this server; a bond passes on the bridge it is on.
  const by = new Map(ifaces.map((i) => [i.name, i]));
  const bridgeOf = (port: string) => {
    const up = by.get(by.get(port)?.master ?? '');
    return up?.kind === 'bond' ? up.master : (up?.name ?? '');
  };
  const names = new Map(namedNics(next, node).map((n) => [`${n.group}.${n.position}`, n.name]));
  const known = new Set(moreBridges(next).map((b) => b.name));
  const mine = next.network.nodePorts?.[String(node)];
  const before = explicitLayout(configForNode(next, node));
  const layout = before.map((l) => {
    const bridge = l.ports.map((ref) => bridgeOf(names.get(ref) ?? '')).find((b) => known.has(b));
    return bridge && !l.bridge ? { ...l, bridge } : l;
  });
  if (layout.every((l, i) => l === before[i])) return next;
  const { nodePorts } = next.network;
  return {
    ...next,
    network: mine
      ? {
          ...next.network,
          nodePorts: { ...nodePorts, [String(node)]: { ...mine, portLayout: layout } },
        }
      : { ...next.network, portLayout: layout },
  };
}
