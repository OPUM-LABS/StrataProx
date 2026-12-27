import { guestVlans } from './guestVlans.ts';
import type { Locale } from '../i18n/types.ts';
import { MESSAGES } from '../i18n/messages.ts';
import { isRouterDevice, isRouterPair, routerOf } from '../model/router.ts';
import { NIC_SPEED_GBPS } from '../model/derive.ts';
import type { NicSpeed, ProjectConfig } from '../model/schema.ts';
import { onlyForMaintenance } from '../model/switches.ts';
import { outsideDevices } from './addressPlan.ts';
import type { FailureEffect } from './switchFailure.ts';
import type { NetworkPlan } from './networkGenerator.ts';
import { routesOnNode } from './sdnGenerator.ts';

/**
 * What connects the networks: the router of the internet line, a firewall, or the switch, and
 * which way each network goes. StrataProx plans no rules for it; it shows what depends on it. Pure.
 */

/** `servers`: the SDN zone itself routes on the servers. */
export type Way = 'router' | 'switch' | 'none' | 'servers';

export interface RoutedNetwork {
  /** `management`, `vm`, `oob` or `vnet:<id>`, as in `router.routes`. */
  key: string;
  /** The VNet; '' = one of the plan's own networks. */
  vnet: string;
  vlan: number | null;
  subnet: string;
  /** It is a VLAN or the plain network there; tunnels between the servers are not. */
  onSwitch: boolean;
  by: Way;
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
    n ? [{ key, vnet: '', vlan: n.vlan, subnet: n.subnet, onSwitch: true, by: way(key) }] : [];
  /** Of the guests, beside their first one. */
  const further = guestVlans(config).map((v): RoutedNetwork => ({
    ...{ key: `vlan:${v.vlan}`, vnet: v.name || `VLAN ${v.vlan}`, vlan: v.vlan },
    ...{ subnet: v.subnet, onSwitch: true, by: way(`vlan:${v.vlan}`) },
  }));
  const vnets =
    stack === 'sdn'
      ? sdn.vnets.map((v): RoutedNetwork => ({
          ...{ key: `vnet:${v.id}`, vnet: v.id, vlan: sdn.zoneType === 'vlan' ? v.tag : null },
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
    ...(oob.placement === 'none' ? [] : [{ key: 'oob', vnet: '', vlan: oob.vlan, subnet: oob.subnet, onSwitch: !onlyForMaintenance(config), by: way('oob') }]), // prettier-ignore
  ];
}

/**
 * The ports of a firewall: what passes from one network to another goes in and out there, so as
 * fast as the servers have it, up to 10 GbE. The router of an internet line has 1 GbE.
 */
export function routerSpeed(config: ProjectConfig, plan: NetworkPlan): NicSpeed {
  const chosen = config.order?.cables?.router?.speed;
  if (chosen) return chosen;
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
  const mine = routedNetworks(config, plan).filter((n) => n.by === 'router');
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
