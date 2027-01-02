// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { inManagement } from '../model/maintenance.ts';
import { islandsOf } from './switchNet.ts';
import { guestVlans } from './guestVlans.ts';
import type { Locale } from '../i18n/types.ts';
import { MESSAGES } from '../i18n/messages.ts';
import { isRouterDevice, isRouterPair, routerOf } from '../model/router.ts';
import { NIC_SPEED_GBPS } from '../model/derive.ts';
import type { NicSpeed, PortLink, ProjectConfig, RouterConfig } from '../model/schema.ts';
import { THIRD_SWITCH, switchIndex, onlyForMaintenance } from '../model/switches.ts';
import { outsideDevices } from './addressPlan.ts';
import { deviceCables } from './cables.ts';
import type { FailureEffect } from './switchFailure.ts';
import type { NetworkPlan } from './networkGenerator.ts';
import { numberOf } from './plainVlans.ts';
import { routesOnNode } from './sdnGenerator.ts';

/**
 * What connects the networks: the router of the internet line, a firewall, or the switch, and
 * which way each network goes. StrataProx plans no rules for it; it shows what depends on it. Pure.
 */

/** `servers`: the SDN zone itself routes on the servers; `line`: its cable goes past all of them. */
export type Way = 'router' | 'switch' | 'none' | 'servers' | 'line';

export interface RoutedNetwork {
  /** `management`, `vm`, `oob`, `vnet:<id>` or `bridge:<name>`, as in `router.routes`. */
  key: string;
  /** The VNet; '' = one of the plan's own networks. */
  vnet: string;
  vlan: number | null;
  subnet: string;
  /** It is a VLAN or the plain network there; tunnels between the servers are not. */
  onSwitch: boolean;
  by: Way;
  /** It is to go through the firewall, which has no cable there (`network.oob-unrouted`). */
  cut?: true;
}

export const bridgeKey = (name: string): string => `bridge:${name}`;

/** How a bridge beside the main one is plugged in; null = it is only inside the servers. */
function portOfBridge({ network }: ProjectConfig, name: string): PortLink | null {
  const all = [network, ...Object.values(network.nodePorts ?? {})];
  return all.flatMap((x) => x.portLayout ?? []).find((l) => l.bridge === name) ?? null;
}

/**
 * Who routes the network of a bridge beside the main one: one without a port reaches nothing, and of
 * the others nobody knows it before somebody says so (null).
 */
export function bridgeWay(config: ProjectConfig, name: string): Way | null {
  const { router } = config.network;
  const said = router?.routes?.[bridgeKey(name)];
  if (portOfBridge(config, name)?.to === 'router') return 'line';
  if (!router) return null;
  if (!said) return portOfBridge(config, name) ? null : 'none';
  return router.kind === 'switch' && said === 'router' ? 'switch' : said;
}

/** A network of `network.serverNets` in `router.routes`. */
export const netKey = (id: string): string => `net:${id}`;

/** Who routes the network with this key; null = nobody has said it yet, undefined = nobody can. */
export function wayOf(
  config: ProjectConfig,
  plan: NetworkPlan,
  key: string,
): RoutedNetwork['by'] | null | undefined {
  if (key.startsWith('bridge:')) return bridgeWay(config, key.slice('bridge:'.length));
  if (!config.network.router) return null;
  if (key.startsWith('net:')) return netWay(config, key.slice('net:'.length));
  return routedNetworks(config, plan).find((n) => n.key === key)?.by;
}

/** Who routes a further network of the servers: nobody, before somebody says so. */
export function netWay(config: ProjectConfig, id: string): Way | null {
  const { router } = config.network;
  if (!router) return null;
  const said = router.routes?.[netKey(id)] ?? 'none';
  return router.kind === 'switch' && said === 'router' ? 'switch' : said;
}

/** The device routes every network from now on, also those of bridges with a port. */
export function routedByAll(config: ProjectConfig, kind: RouterConfig['kind']): RouterConfig {
  const { router, bridges = [] } = config.network;
  const next: RouterConfig = { place: 'device', pair: false, guests: [], ...router, kind };
  const more = bridges.filter((b) => {
    const port = portOfBridge(config, b.name);
    return port !== null && !port.to;
  });
  delete next.routes;
  if (more.length > 0)
    next.routes = Object.fromEntries(more.map((b) => [bridgeKey(b.name), 'router' as const]));
  return next;
}

/** What leads to the internet, in one answer. */
export const ROUTER_ANSWERS = ['router', 'firewall', 'pair', 'vm', 'switch'] as const;
export type RouterAnswer = (typeof ROUTER_ANSWERS)[number];

export function routerAnswer({ network: { router } }: ProjectConfig): RouterAnswer | null {
  if (!router) return null;
  if (router.kind !== 'firewall') return router.kind;
  return router.place === 'vm' ? 'vm' : router.pair ? 'pair' : 'firewall';
}

/** The router for this answer; undefined = nobody has said it. */
export function answeredRouter(
  config: ProjectConfig,
  answer: RouterAnswer | null,
): RouterConfig | undefined {
  if (!answer) return undefined;
  const { router } = config.network;
  const kind = answer === 'router' || answer === 'switch' ? answer : 'firewall';
  // The same kind of device keeps what was said about single networks.
  const next = router?.kind === kind ? { ...router } : routedByAll(config, kind);
  if (kind !== 'firewall') return next;
  const pair = answer === 'pair';
  // Its cables are others then.
  if (next.pair !== pair || (next.place === 'vm') !== (answer === 'vm')) delete next.on;
  return {
    ...next,
    ...{ place: answer === 'vm' ? 'vm' : 'device', pair },
    guests: next.guests.slice(0, pair ? 2 : 1),
  };
}

/** The switch for remote maintenance stands alone, and the firewall has no cable to it. */
export function isOobCut(config: ProjectConfig): boolean {
  const router = routerOf(config);
  if (!router || !isRouterDevice(router) || !onlyForMaintenance(config) || inManagement(config)) return false; // prettier-ignore
  const own = config.switchFaces?.own ?? [];
  if (own.some((o) => switchIndex(o.on) === THIRD_SWITCH && /^router/.test(o.device ?? ''))) return false; // prettier-ignore
  return islandsOf(config).some((g) => g.length === 1 && g[0] === THIRD_SWITCH);
}

/** The networks that need a way out: those of storage, Ceph and Corosync stay among themselves. */
export function routedNetworks(config: ProjectConfig, plan: NetworkPlan): RoutedNetwork[] {
  const { router, sdn, stack, oob } = config.network;
  if (!router) return [];
  const way = (key: string): Way =>
    router.kind === 'switch' ? 'switch' : (router.routes?.[key] ?? 'router');
  const management = plan.assignments.find((a) => a.role === 'management');
  const vm = plan.assignments.find((a) => a.role === 'vm');
  const own = (key: 'management' | 'vm', n: typeof vm): RoutedNetwork[] =>
    n
      ? [
          {
            key,
            vnet: '',
            vlan: numberOf(config, n),
            subnet: n.subnet,
            onSwitch: true,
            by: way(key),
          },
        ]
      : [];
  /** Of the guests, beside their first one. */
  const further = guestVlans(config).map((v): RoutedNetwork => ({
    ...{ key: `vlan:${v.vlan}`, vnet: v.name || `VLAN ${v.vlan}`, vlan: v.vlan },
    ...{ subnet: v.subnet, onSwitch: true, by: way(`vlan:${v.vlan}`) },
  }));
  const ofNets = plan.nets.flatMap((n): RoutedNetwork[] =>
    router.routes?.[netKey(n.id)]
      ? [{ key: netKey(n.id), vnet: n.name || `VLAN ${n.vlan}`, vlan: n.vlan, subnet: n.subnet, onSwitch: true, by: netWay(config, n.id)! }] // prettier-ignore
      : [],
  );
  /** Those somebody said something about. */
  const ofBridges = (config.network.bridges ?? []).flatMap((b): RoutedNetwork[] => {
    const key = bridgeKey(b.name);
    const port = portOfBridge(config, b.name);
    if (!router.routes?.[key] || port?.to) return [];
    const at = { vlan: port?.native ?? null, subnet: b.subnet, onSwitch: port !== null };
    return [{ key, vnet: b.note || b.name, ...at, by: bridgeWay(config, b.name)! }];
  });
  const vnets =
    stack === 'sdn'
      ? sdn.vnets.map((v): RoutedNetwork => ({
          ...{
            key: `vnet:${v.id}`,
            vnet: v.alias || v.id,
            vlan: sdn.zoneType === 'vlan' ? v.tag : null,
          },
          ...{ subnet: v.subnet, onSwitch: sdn.zoneType === 'vlan' },
          by: routesOnNode(sdn.zoneType) ? 'servers' : way(`vnet:${v.id}`),
        }))
      : [];
  return [
    ...own('management', management),
    ...(vnets.length > 0
      ? vnets
      : // Guests in the network of the servers go the way of that one.
        vm && vm.subnet !== management?.subnet
        ? own('vm', vm)
        : []),
    ...further,
    ...ofBridges,
    ...ofNets,
    ...(oob.placement === 'none' || inManagement(config) ? [] : [{ key: 'oob', vnet: '', vlan: oob.vlan, subnet: oob.subnet, onSwitch: !onlyForMaintenance(config), by: way('oob'), ...(way('oob') === 'router' && isOobCut(config) && { cut: true as const }) }]), // prettier-ignore
  ];
}

/** The ports of the firewall or router: as somebody said, else as it is planned (cables.ts). */
export const routerSpeed = (config: ProjectConfig, plan: NetworkPlan): NicSpeed =>
  config.order?.cables?.router?.speed ??
  deviceCables(config, plan).find((r) => r.device === 'router')?.speed ??
  usualRouterSpeed(config, plan);

/**
 * The ports of a firewall as long as nobody has said them: what passes from one network to another goes in and out there, so as
 * fast as the servers have it, up to 10 GbE. The router of an internet line has 1 GbE.
 */
export function usualRouterSpeed(config: ProjectConfig, plan: NetworkPlan): NicSpeed {
  if (config.network.router?.kind !== 'firewall') return '1G';
  const all = plan.links
    .filter((l) => !l.purposes.includes('unused'))
    .flatMap((l) => l.members.map((m) => m.speed));
  const top = all.reduce(
    (a, b) => (NIC_SPEED_GBPS[b] > NIC_SPEED_GBPS[a] ? b : a),
    '1G' as NicSpeed,
  );
  return NIC_SPEED_GBPS[top] >= 10 ? '10G' : top;
}

export function networkLabel(n: RoutedNetwork, locale: Locale): string {
  const M = MESSAGES[locale];
  if (n.vnet) return n.vnet;
  return n.key === 'oob'
    ? M.engine.network.ipPlan.oob
    : M.common.labels.trafficRole[n.key as 'management' | 'vm'];
}

/** `The firewall`, `The internet router`: at the start of a sentence. */
export const routerName = (config: ProjectConfig, locale: Locale): string =>
  MESSAGES[locale].engine.router.the[routerOf(config)?.kind ?? 'router'];

/** Devices of the plan that the servers reach only through it, as they are in another network. */
export const throughRouter = (
  config: ProjectConfig,
  plan: NetworkPlan,
  locale: Locale,
): string[] =>
  routedNetworks(config, plan).find((n) => n.key === 'management')?.by === 'router'
    ? outsideDevices(config, plan, locale).map((d) => d.label)
    : [];

/** What stops when it fails, and what goes on. */
export function routerEffects(
  config: ProjectConfig,
  plan: NetworkPlan,
  locale: Locale,
): FailureEffect[] {
  const router = routerOf(config);
  if (!router) return [];
  const t = MESSAGES[locale].engine.router;
  const effects: FailureEffect[] = [];
  const add = (severity: FailureEffect['severity'], text: string) =>
    effects.push({ severity, text });
  if (isRouterPair(router)) {
    add('warning', t.takesOver);
    if (!isRouterDevice(router)) add('info', t.notTogether);
    return effects;
  }
  const what = routerName(config, locale);
  const mine = routedNetworks(config, plan).filter((n) => n.by === 'router' && !n.cut);
  const nets = mine.map((n) => networkLabel(n, locale)).join(', ');
  add('critical', mine.length > 1 ? t.down(what, nets) : t.noInternet(what));
  if (config.network.addressing.dnsServer === config.network.addressing.gateway)
    add('warning', t.noNames);
  const devices = throughRouter(config, plan, locale);
  if (devices.length > 0) add('warning', t.outOfReach(devices.join(', ')));
  const management = mine.find((n) => n.key === 'management');
  if (management) add('info', t.wayIn(management.subnet));
  add('info', plan.derived.isCluster ? t.clusterGoesOn : t.serverGoesOn);
  return effects;
}

/** In a line: what connects the networks, and which go another way. */
export function routingFact(config: ProjectConfig, plan: NetworkPlan, locale: Locale): string {
  const t = MESSAGES[locale].engine.router;
  const router = routerOf(config);
  const main = !router
    ? t.fact.switch
    : isRouterDevice(router)
      ? t.fact[isRouterPair(router) ? 'pair' : router.kind]
      : t.fact[isRouterPair(router) ? 'vms' : 'vm'];
  const others = routedNetworks(config, plan).filter((n) => router !== null && n.by !== 'router');
  const list = others.map(
    (n) => `${networkLabel(n, locale)}: ${t.way[n.by as 'switch' | 'none' | 'servers']}`,
  );
  return main + (list.length > 0 ? t.fact.but(list.join(', ')) : '');
}

/** The gateway of the servers is a VM on this cluster: before it is set up, nobody answers there. */
export function gatewayIsVm(config: ProjectConfig, plan: NetworkPlan): boolean {
  const router = routerOf(config);
  if (!router || isRouterDevice(router)) return false;
  return routedNetworks(config, plan).find((n) => n.key === 'management')?.by === 'router';
}

/** The networks of the VMs a firewall connects with that of the servers: its rules keep them apart. */
export function keptApart(config: ProjectConfig, plan: NetworkPlan): RoutedNetwork[] {
  if (config.network.router?.kind !== 'firewall') return [];
  const all = routedNetworks(config, plan).filter((n) => n.by === 'router');
  return all.some((n) => n.key === 'management') ? all.filter((n) => !['management', 'oob'].includes(n.key)) : []; // prettier-ignore
}
