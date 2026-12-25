import { deviceName } from '../model/naming.ts';
import { csvFile } from '../lib/csv.ts';
import { NIC_SPEED_GBPS, NIC_SPEED_LABEL } from '../model/derive.ts';
import type { Locale } from '../i18n/types.ts';
import { namedNics } from '../model/nicNames.ts';
import { isRouterDevice, isRouterPair, routerOf } from '../model/router.ts';
import type { NicSpeed, ProjectConfig, TrafficRole } from '../model/schema.ts';
import { guestVlans } from './guestVlans.ts';
import { guestNetwork, planForNode, type Link, type NetworkPlan } from './networkGenerator.ts';
import { allNodes } from './networkRenderer.ts';
import { oobOnSwitch, oobPlan } from './oobPlan.ts';
import { deviceLabel } from './deviceList.ts';
import { routedNetworks, routerSpeed } from './router.ts';
import { otherSwitch, routerDual, routerSwitch, switchCabling, switchCount, switchLetter, uplinksOf } from './switchFailure.ts'; // prettier-ignore

/**
 * The switch side of the plan, vendor-neutral: one row per cable from a server to a switch,
 * following the cabling rule of `switchCabling` (the one the failure simulation uses).
 * Mesh ports are cabled server to server and are not part of it.
 */

export interface SwitchPortRow {
  /** Of the cable, `server-1/0.1` or `router`: stays when a name changes. */
  key: string;
  /** Switch index (0 = A). */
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
  /** Ports available per switch as entered (0 = not specified). */
  available: number;
}

/** VLANs on a link: the untagged one and the tagged ones (the VNets of an SDN VLAN zone too). */
function linkVlans(
  config: ProjectConfig,
  plan: NetworkPlan,
  link: Link,
): { untagged: number | 'native' | null; tagged: number[] } {
  const vlans = config.network.addressing.vlans;
  const here = plan.assignments.filter((a) => a.link === link.name);
  // VNets without a VLAN (tunnels, routing) are not on the wire as a network of their own.
  const plain = here.find((a) => a.vlan === null && !a.vnet);
  const network = (role: TrafficRole) => (role === 'vm' ? guestNetwork(config) : vlans[role]);
  const untagged = plain ? (network(plain.sharesAddressWith ?? plain.role).id ?? 'native') : null;
  const tagged = new Set(here.flatMap((a) => (a.vlan === null ? [] : [a.vlan])));
  // The further networks of the guests go where the guests are.
  if (here.some((a) => a.role === 'vm')) for (const v of guestVlans(config)) tagged.add(v.vlan);
  if (typeof untagged === 'number') tagged.delete(untagged);
  return { untagged, tagged: [...tagged].sort((a, b) => a - b) };
}

export function switchPortPlan(
  config: ProjectConfig,
  plan: NetworkPlan,
  locale: Locale = 'en',
): SwitchPortPlan {
  const oob = oobPlan(config);
  const switches: SwitchPorts[] = Array.from({ length: switchCount(config) }, (_, index) => ({
    index,
    letter: switchLetter(index),
    name: deviceName(config, `switch-${index}`),
    rows: [],
    others: [],
    bySpeed: [],
    oob: 0,
    total: 0,
  }));

  for (const node of allNodes(config)) {
    // Its own names keep the shared link's name, its own ports have links of their own.
    const own = config.network.nodePorts?.[String(node.index)]
      ? planForNode(config, node.index, plan)
      : plan;
    const names = namedNics(config, node.index);
    const cabling = switchCabling(config, own);
    for (const link of uplinksOf(own)) {
      const vlans = linkVlans(config, own, link);
      const lacp = link.kind === 'bond' && link.bondMode === '802.3ad';
      link.members.forEach((m, i) => {
        const port = names.find((n) => n.slot === m.slot)?.name ?? m.name;
        const sw = switches[cabling[link.name]?.[i] ?? 0]!;
        const lag = lacp ? `${node.hostname}-${link.name}` : null;
        sw.rows.push({
          key: `server-${node.index}/${m.ref}`,
          switch: sw.index,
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

  for (const r of routerRows(config, plan, locale)) switches[r.switch]!.others.push(r);

  for (const sw of switches) {
    const counts = new Map<NicSpeed, number>();
    for (const r of allRows(sw)) counts.set(r.speed, (counts.get(r.speed) ?? 0) + 1);
    sw.bySpeed = [...counts]
      .map(([speed, count]) => ({ speed, count }))
      .sort((a, b) => NIC_SPEED_GBPS[a.speed] - NIC_SPEED_GBPS[b.speed]);
    sw.oob = oobOnSwitch(oob, sw.index).length;
    sw.total = sw.rows.length + sw.others.length + sw.oob;
  }
  return { switches, available: config.network.switch.portsPerSwitch };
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
  const first = routerSwitch(config);
  return (isRouterPair(router) ? ['router', 'router-2'] : ['router']).map((key, i) => {
    const host = deviceName(config, key) ?? deviceLabel(config, key, locale);
    return {
      key,
      ...{ switch: i === 1 && routerDual(config) ? otherSwitch(first) : first, node: 0, host },
      ...{ port: 'LAN', link: 'LAN', lag: null, speed: routerSpeed(config, plan) },
      ...{ untagged: mine.some((n) => n.vlan === null) ? 'native' : null, tagged, mtu: 1500 },
      description: `${host} LAN`,
    };
  });
}

/** `Switch A · abc-sw-001`. */
export const switchTitle = (sw: Pick<SwitchPorts, 'name'>, label: string): string =>
  sw.name ? `${label} · ${sw.name}` : label;

/** Switches with more server ports than entered as available. */
export const overfullSwitches = (p: SwitchPortPlan): SwitchPorts[] =>
  p.available > 0 ? p.switches.filter((s) => s.total > p.available) : [];

/** The port plan as CSV, one row per cable, with a header line in the given words. */
export function switchPortCsv(
  p: SwitchPortPlan,
  header: readonly string[],
  t: Pick<SwitchPortTexts, 'switchName' | 'native'>,
): string {
  const single = p.switches.length === 1;
  const rows: (string | number)[][] = [];
  for (const sw of p.switches)
    for (const r of allRows(sw))
      rows.push([
        switchTitle(sw, t.switchName(sw.letter, single)),
        r.host,
        r.port,
        r.link,
        r.lag ?? '',
        NIC_SPEED_LABEL[r.speed],
        r.untagged === 'native' ? t.native : (r.untagged ?? ''),
        r.tagged.join(' '),
        r.mtu,
        r.description,
      ]);
  return csvFile(header, rows);
}

export interface SwitchPortTexts {
  /** Column titles: server, port, link, LAG, speed, untagged, tagged, MTU, description. */
  columns: readonly string[];
  /** Heading of one switch's table. */
  heading: (name: string, total: number, speeds: string) => string;
  switchName: (letter: string, single: boolean) => string;
  /** Untagged on the switch's native VLAN (no VLAN number in the plan). */
  native: string;
  /** Out-of-band ports on the switch (listed with the firmware step). */
  oob: (n: number) => string;
}

/** The port plan as aligned text tables, one per switch (for the plan, Markdown and PDF). */
export function switchPortTables(p: SwitchPortPlan, t: SwitchPortTexts): string {
  const single = p.switches.length === 1;
  return p.switches
    .map((sw) => {
      const rows = allRows(sw).map((r) => [
        r.host,
        r.port,
        r.link,
        r.lag ?? '–',
        NIC_SPEED_LABEL[r.speed],
        r.untagged === null ? '–' : r.untagged === 'native' ? t.native : String(r.untagged),
        r.tagged.length ? r.tagged.join(',') : '–',
        String(r.mtu),
        r.description,
      ]);
      const table = [[...t.columns], ...rows];
      const widths = table[0]!.map((_, c) => Math.max(...table.map((row) => row[c]!.length)));
      const line = (row: string[]) =>
        row.map((cell, c) => (c === row.length - 1 ? cell : cell.padEnd(widths[c]!))).join('  ');
      const speeds = [
        ...sw.bySpeed.map((b) => `${b.count}× ${NIC_SPEED_LABEL[b.speed]}`),
        ...(sw.oob ? [t.oob(sw.oob)] : []),
      ].join(', ');
      return [
        `# ${t.heading(switchTitle(sw, t.switchName(sw.letter, single)), sw.total, speeds)}`,
        ...table.map(line),
      ].join('\n');
    })
    .join('\n\n');
}
