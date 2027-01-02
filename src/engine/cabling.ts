// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import type { ProjectConfig, TrafficRole } from '../model/schema.ts';
import type { ServerFacts } from '../model/serverFacts.ts';
import { planForNode, type NetworkPlan } from './networkGenerator.ts';
import { allNodes } from './networkRenderer.ts';
import { switchCabling, switchCount } from './switchFailure.ts';
import { networkSwitches, onlyForMaintenance, switchKey, THIRD_SWITCH } from '../model/switches.ts';

/**
 * How the servers are really plugged into the switches, as LLDP tells, beside what the plan says.
 * Which real switch is A and which B nobody knows beforehand: the names in the design say it,
 * else the ports themselves. Pure.
 */

/** The switch at a port; '' = one without a name. */
export interface Neighbour {
  nic: string;
  name: string;
  /** Its port there, as the switch calls it. */
  port?: string | undefined;
}
export interface Plug extends Neighbour {
  node: number;
  host: string;
  /** Link of the plan, e.g. `bond0`. */
  link: string;
  /** Switch of the plan, 0 for A. */
  planned: number;
}

const short = (name: string) => name.toLowerCase().split('.')[0]!;

/** The neighbours that are switches and not another server of the cluster. */
export const switchesAt = (list: readonly Neighbour[], hosts: readonly string[]): Neighbour[] => {
  const own = new Set(hosts.map(short));
  return list.filter((n) => !own.has(short(n.name)));
};

/** The ports of a server that a switch answers at, with what the plan says about each. */
export function plugsOf(
  config: ProjectConfig,
  base: NetworkPlan,
  node: number,
  host: string,
  neighbours: readonly Neighbour[],
): Plug[] {
  const plan = planForNode(config, node, base);
  const cabling = switchCabling(config, plan, node);
  return neighbours.flatMap((n) => {
    const link = plan.links.find((l) => l.members.some((m) => m.name === n.nic));
    const planned = link && cabling[link.name]?.[link.members.findIndex((m) => m.name === n.nic)];
    // What hangs on a switch for remote maintenance only says nothing about the others.
    const aside = planned === THIRD_SWITCH && onlyForMaintenance(config);
    return planned === undefined || aside || !n.name
      ? []
      : [{ ...n, node, host, link: link!.name, planned }];
  });
}

/**
 * The names of the switches that fit the ports best, by their number; `known` are those of the
 * design. One that nothing hangs on has none.
 */
export function switchOrder(
  config: ProjectConfig,
  plugs: readonly Plug[],
  known: readonly string[] = [],
): string[] {
  const names = [...new Set(plugs.map((p) => p.name))].sort((a, b) =>
    a.localeCompare(b, 'en', { numeric: true }),
  );
  const there = networkSwitches(config);
  if (there.length === 1 || names.length < 2) return names.slice(0, 1);
  const given = Array.from(known, (k) =>
    k ? names.find((n) => short(n) === short(k)) : undefined,
  );
  if (there.length > 2) {
    const out: string[] = [];
    const free = new Set(names);
    const give = (index: number, name: string | undefined) => {
      if (name === undefined || !free.delete(name)) return;
      out[index] = name;
    };
    for (const i of there) give(i, given[i]);
    // Of the rest the clearest first: the most ports on one and the same.
    const votes = there
      .filter((i) => out[i] === undefined)
      .flatMap((i) =>
        names.map((name) => ({
          i,
          name,
          n: plugs.filter((p) => p.planned === i && p.name === name).length,
        })),
      )
      .filter((v) => v.n > 0)
      .sort((a, b) => b.n - a.n);
    for (const v of votes) if (out[v.i] === undefined) give(v.i, v.name);
    return out;
  }
  if (given[0] && given[1] && given[0] !== given[1]) return [given[0], given[1]];
  const fits = (order: string[]) => plugs.filter((p) => order[p.planned] === p.name).length;
  return names
    .flatMap((a) => names.filter((b) => b !== a).map((b) => [a, b]))
    .reduce((best, x) => (fits(x) > fits(best) ? x : best));
}

export interface CablingCheck {
  /** Ports that go to another switch than planned. */
  wrong: (Plug & { wants: string })[];
  /** Links that should reach two switches and have all their ports on one. */
  oneSwitch: { node: number; link: string; name: string }[];
  /** Servers whose two Corosync links both go to this switch. */
  corosync: { node: number; name: string }[];
  /** Ports that go where they should, by server. */
  right: Map<number, number>;
}

const RINGS: readonly TrafficRole[] = ['corosync0', 'corosync1'];

/** What the switches say about the ports of the servers, and the names of switch A and B. */
export function readPlugs(
  config: ProjectConfig,
  base: NetworkPlan,
  servers: Record<string, ServerFacts>,
): { plugs: Plug[]; order: string[] } {
  const nodes = allNodes(config);
  const hosts = nodes.map((n) => n.hostname);
  const plugs = nodes.flatMap((n) =>
    plugsOf(
      config,
      base,
      n.index,
      n.hostname,
      switchesAt(servers[String(n.index)]?.live.neighbours ?? [], hosts),
    ),
  );
  const { devices } = config.network.naming;
  const known: string[] = [];
  for (const i of [0, 1, ...networkSwitches(config)]) known[i] = devices?.[switchKey(i)] ?? '';
  return { plugs, order: plugs.length > 0 ? switchOrder(config, plugs, known) : [] };
}

/** The cables of the servers that were read; null when no switch said who it is. */
export function checkCabling(
  config: ProjectConfig,
  base: NetworkPlan,
  servers: Record<string, ServerFacts>,
): CablingCheck | null {
  const nodes = allNodes(config);
  const { plugs, order } = readPlugs(config, base, servers);
  if (plugs.length === 0) return null;
  const out: CablingCheck = { wrong: [], oneSwitch: [], corosync: [], right: new Map() };
  const two = switchCount(config) > 1;
  for (const { index } of nodes) {
    const mine = plugs.filter((p) => p.node === index);
    const told = new Set<string>();
    for (const link of new Set(mine.map((p) => p.link))) {
      const ports = mine.filter((p) => p.link === link);
      const [first] = ports;
      if (
        two &&
        new Set(ports.map((p) => p.planned)).size > 1 &&
        ports.every((p) => p.name === first!.name)
      ) {
        out.oneSwitch.push({ node: index, link, name: first!.name });
        told.add(link);
      }
    }
    const plan = planForNode(config, index, base);
    const rings = RINGS.map((r) => plan.assignments.find((a) => a.role === r)?.link);
    const at = rings.map((l) => new Set(mine.filter((p) => p.link === l).map((p) => p.name)));
    const planned = rings.map(
      (l) => new Set(mine.filter((p) => p.link === l).map((p) => p.planned)),
    );
    const both = [...at[0]!, ...at[1]!];
    if (
      two &&
      rings[0] !== rings[1] &&
      at.every((s) => s.size > 0) &&
      new Set([...planned[0]!, ...planned[1]!]).size > 1 &&
      new Set(both).size === 1
    )
      out.corosync.push({ node: index, name: both[0]! });
    const known = mine.filter((p) => order[p.planned] !== undefined);
    out.right.set(index, known.filter((p) => order[p.planned] === p.name).length);
    out.wrong.push(
      ...known
        .filter((p) => order[p.planned] !== p.name && !told.has(p.link))
        .map((p) => ({ ...p, wants: order[p.planned]! })),
    );
  }
  return out;
}
