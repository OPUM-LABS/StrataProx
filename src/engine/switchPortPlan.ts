// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { MESSAGES } from '../i18n/messages.ts';
import { deviceName } from '../model/naming.ts';
import { switchesActAsOne, NIC_SPEED_GBPS } from '../model/derive.ts';
import type { Locale } from '../i18n/types.ts';
import { namedNics } from '../model/nicNames.ts';
import { isWithoutCable } from '../model/noCable.ts';
import { isRouterDevice, routerOf } from '../model/router.ts';
import type { NicSpeed, ProjectConfig, TrafficRole } from '../model/schema.ts';
import { guestVlans } from './guestVlans.ts';
import {
  guestNetwork,
  planForNode,
  type Link,
  type NetworkPlan,
  type RoleAssignment,
} from './networkGenerator.ts';
import { allNodes } from './networkRenderer.ts';
import { oobOnSwitch, oobPlan } from './oobPlan.ts';
import { deviceLabel } from './deviceList.ts';
import { routedNetworks, routerSpeed } from './router.ts';
import { MANAGEMENT_SWITCH, routerCables, switchCabling, uplinksOf } from './switchFailure.ts'; // prettier-ignore
import {
  letterOf,
  networkSwitches,
  noVlansAtAll,
  onlyForMaintenance,
  switchKey,
} from '../model/switches.ts';

/**
 * The switch side of the plan, vendor-neutral: one row per cable from a server to a switch,
 * following the cabling rule of `switchCabling` (the one the failure simulation uses). A port
 * without a cable on purpose has none.
 * Mesh ports are cabled server to server and are not part of it.
 */

export interface SwitchPortRow {
  /** Of the cable, `server-1/0.1` or `router`: stays when a name changes. */
  key: string;
  /** The number of the switch (model/switches.ts). */
  switch: number;
  /** Server number (1-based) and host name. */
  node: number;
  host: string;
  /** Interface name on that server (its own name when it has one). */
  port: string;
  /** Link it belongs to: the bond, or the port itself. */
  link: string;
  /** LACP port-channel for 802.3ad bonds (spanning both switches with MLAG), else null. */
  lag: string | null;
  speed: NicSpeed;
  /**
   * Untagged traffic on this port: its VLAN (access/native VLAN), 'native' when the plan
   * gives it no VLAN number (the switch's own native VLAN), or null when everything is tagged.
   */
  untagged: number | 'native' | null;
  /** VLANs tagged on this port, ascending. */
  tagged: number[];
  mtu: number;
  /** Suggested port description. */
  description: string;
}

export interface SwitchPorts {
  index: number;
  letter: string;
  /** Its host name; null when the name pattern has no `{type}`. */
  name: string | null;
  rows: SwitchPortRow[];
  /** The ports of a firewall or router (engine/router.ts); its `node` is 0. */
  others: SwitchPortRow[];
  /** Ports used per speed, slowest first (without the out-of-band ones). */
  bySpeed: { speed: NicSpeed; count: number }[];
  /** Out-of-band ports on this switch (`network.oob.placement` 'shared'), 1 GbE each. */
  oob: number;
  /** Ports used in all: of the servers, the firewall and the out-of-band ones. */
  total: number;
}

export interface SwitchPortPlan {
  switches: SwitchPorts[];
  /** Ports of the servers on a switch for remote maintenance only, and its letter. */
  management: SwitchPortRow[];
  /** '' = there is no such switch. */
  third: string;
  /** Ports available per switch as entered (0 = not specified). */
  available: number;
}

/** VLANs on a link: the untagged one and the tagged ones (the VNets of an SDN VLAN zone too). */
export function linkVlans(
  config: ProjectConfig,
  plan: NetworkPlan,
  link: Link,
): { untagged: number | 'native' | null; tagged: number[] } {
  const vlans = config.network.addressing.vlans;
  const here = plan.assignments.filter((a) => a.link === link.name);
  // Switches that know none have one network on a port, without a number.
  if (noVlansAtAll(config))
    return { untagged: here.length > 0 || link.open ? 'native' : null, tagged: [] };
  // VNets without a VLAN (tunnels, routing) are not on the wire as a network of their own.
  const plain = here.find((a) => a.vlan === null && !a.vnet);
  const network = (role: TrafficRole) => (role === 'vm' ? guestNetwork(config) : vlans[role]);
  const own = plain ? (network(plain.sharesAddressWith ?? plain.role).id ?? 'native') : null;
  // Nothing of the plan goes untagged: what somebody chose for a further network does.
  // The VMs of a further bridge go untagged too, in a VLAN nobody gave a number.
  const chosen = config.network.switch.vlan8021q ? (link.native ?? null) : null;
  const untagged = own ?? chosen ?? (link.open ? 'native' : null);
  const tagged = new Set(here.flatMap((a) => (a.vlan === null ? [] : [a.vlan])));
  // The further networks of the guests go where the guests are.
  if (here.some((a) => a.role === 'vm')) for (const v of guestVlans(config)) tagged.add(v.vlan);
  for (const n of plan.nets) if (n.link === link.name) tagged.add(n.vlan);
  if (config.network.switch.vlan8021q) for (const v of link.vlans ?? []) tagged.add(v);
  if (typeof untagged === 'number') tagged.delete(untagged);
  return { untagged, tagged: [...tagged].sort((a, b) => a - b) };
}

/** The network of a device beside the servers, as its port on a switch is set up: untagged. */
export const deviceVlan = (config: ProjectConfig, a: RoleAssignment): number | 'native' =>
  a.vlan ??
  (a.role === 'vm' ? guestNetwork(config) : config.network.addressing.vlans[a.role]).id ??
  'native';

export function switchPortPlan(
  config: ProjectConfig,
  plan: NetworkPlan,
  locale: Locale = 'en',
  /** Also the ports that have no cable on purpose, to know where they would be. */
  all = false,
): SwitchPortPlan {
  const oob = oobPlan(config);
  const switches: SwitchPorts[] = networkSwitches(config).map((index) => ({
    index,
    letter: letterOf(config, index),
    name: deviceName(config, switchKey(index)),
    rows: [],
    others: [],
    bySpeed: [],
    oob: 0,
    total: 0,
  }));
  const management: SwitchPortRow[] = [];
  const at = (index: number) => switches.find((s) => s.index === index);

  for (const node of allNodes(config)) {
    // Its own names keep the shared link's name, its own ports have links of their own.
    const own =
      config.network.nodePorts?.[String(node.index)] || config.network.nodeSwitches?.[String(node.index)] // prettier-ignore
        ? planForNode(config, node.index, plan)
        : plan;
    const names = namedNics(config, node.index);
    const cabling = switchCabling(config, own, node.index);
    for (const link of uplinksOf(own)) {
      const vlans = linkVlans(config, own, link);
      const lacp = link.kind === 'bond' && link.bondMode === '802.3ad';
      link.members.forEach((m, i) => {
        if (!all && isWithoutCable(config, node.index, m.ref)) return;
        const port = names.find((n) => n.slot === m.slot)?.name ?? m.name;
        const index = cabling[link.name]?.[i] ?? 0;
        const lag = lacp ? `${node.hostname}-${link.name}` : null;
        (at(index)?.rows ?? management).push({
          key: `server-${node.index}/${m.ref}`,
          switch: index,
          node: node.index,
          host: node.hostname,
          port,
          link: link.kind === 'bond' ? link.name : port,
          lag,
          speed: m.speed,
          ...vlans,
          mtu: link.mtu,
          description: `${node.hostname} ${port}${link.kind === 'bond' ? ` (${link.name})` : ''}`,
        });
      });
    }
  }

  for (const r of routerRows(config, plan, locale)) at(r.switch)!.others.push(r);

  for (const sw of switches) {
    sw.bySpeed = countSpeeds(allRows(sw));
    sw.oob = oobOnSwitch(oob, sw.index).length;
    sw.total = sw.rows.length + sw.others.length + sw.oob;
  }
  return {
    switches,
    management,
    third: onlyForMaintenance(config) ? letterOf(config, MANAGEMENT_SWITCH) : '',
    available: config.network.switch.portsPerSwitch,
  };
}

/** Ports per speed, slowest first. */
function countSpeeds(rows: readonly SwitchPortRow[]): { speed: NicSpeed; count: number }[] {
  const counts = new Map<NicSpeed, number>();
  for (const r of rows) counts.set(r.speed, (counts.get(r.speed) ?? 0) + 1);
  return [...counts]
    .map(([speed, count]) => ({ speed, count }))
    .sort((a, b) => NIC_SPEED_GBPS[a.speed] - NIC_SPEED_GBPS[b.speed]);
}

/** Every port with something in it, the servers first. */
export const allRows = (sw: Pick<SwitchPorts, 'rows' | 'others'>): SwitchPortRow[] => [
  ...sw.rows,
  ...sw.others,
];

/** A firewall or router needs every network it connects on its port. */
function routerRows(config: ProjectConfig, plan: NetworkPlan, locale: Locale): SwitchPortRow[] {
  const router = routerOf(config);
  if (!router || !isRouterDevice(router)) return [];
  const mine = routedNetworks(config, plan).filter((n) => n.by === 'router' && n.onSwitch);
  const tagged = [...new Set(mine.flatMap((n) => (n.vlan === null ? [] : [n.vlan])))].sort(
    (a, b) => a - b,
  );
  return routerCables(config).map(({ key, switch: on }, i, all) => {
    const both = all[1]?.key === 'router/2';
    const device = both ? 'router' : key;
    const host = deviceName(config, device) ?? deviceLabel(config, device, locale);
    const port = both ? `LAN ${i + 1}` : 'LAN';
    // Two ports with the same VLANs are one link, or they make a loop.
    const bundle = both && config.network.switch.lacp8023ad && (switchesActAsOne(config) || new Set(all.map((c) => c.switch)).size === 1); // prettier-ignore
    return {
      key,
      ...{ switch: on, node: 0, host },
      ...{
        port,
        link: 'LAN',
        lag: bundle ? `${host}-LAN` : null,
        speed: routerSpeed(config, plan),
      },
      ...{ untagged: mine.some((n) => n.vlan === null) ? 'native' : null, tagged, mtu: 1500 },
      description: `${host} ${port}${both && !bundle ? ` (${MESSAGES[locale].engine.network.standby})` : ''}`,
    };
  });
}

/** `Switch A · abc-sw-001`. */
export const switchTitle = (sw: Pick<SwitchPorts, 'name'>, label: string): string =>
  sw.name ? `${label} · ${sw.name}` : label;

/** Switches with more server ports than entered as available. */
export const overfullSwitches = (p: SwitchPortPlan): SwitchPorts[] =>
  p.available > 0 ? p.switches.filter((s) => s.total > p.available) : [];
