// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import type { ProjectConfig } from '../model/schema.ts';
import { tidy, withPortsOn, withThirdLikeOthers } from '../model/switchEdit.ts';
import {
  fitsMaintenance,
  onlyForMaintenance,
  switchId,
  THIRD_SWITCH,
  uplinkOf,
} from '../model/switches.ts';
import { planForNode, planNetwork, type Link } from './networkGenerator.ts';
import { allNodes } from './networkRenderer.ts';
import { switchCabling, uplinksOf } from './switchFailure.ts';

/**
 * Which switch the ports of single servers go to. The design says it once for all of them
 * (`portSwitch`); a server whose cable goes elsewhere has an entry of its own (`nodeSwitches`), until
 * all of them go there. Pure.
 */

const linkOf = (c: ProjectConfig, node: number, ref: string): Link | undefined =>
  uplinksOf(planForNode(c, node, planNetwork(c))).find((l) => l.members.some((m) => m.ref === ref));

/** The switch of a port on this server; `shared` = as it would be without an entry of its own. */
function switchOf(c: ProjectConfig, node: number, ref: string, shared = false): number | undefined {
  const plan = planForNode(c, node, planNetwork(c));
  const link = linkOf(c, node, ref);
  const at = link?.members.findIndex((m) => m.ref === ref) ?? -1;
  return link && switchCabling(c, plan, shared ? undefined : node)[link.name]?.[at];
}

function withEntries(
  c: ProjectConfig,
  edit: (node: string, ref: string) => boolean,
  add?: { node: number; ref: string; to: number },
): ProjectConfig {
  const all = Object.entries(c.network.nodeSwitches ?? {}).map(([node, refs]) => [node, Object.fromEntries(Object.entries(refs).filter(([ref]) => edit(node, ref)))] as const); // prettier-ignore
  const next = Object.fromEntries(all);
  if (add) next[String(add.node)] = { ...next[String(add.node)], [add.ref]: switchId(add.to) };
  const left = Object.entries(next).filter(([, refs]) => Object.keys(refs).length > 0);
  const network = { ...c.network, nodeSwitches: Object.fromEntries(left) };
  if (left.length === 0) Reflect.deleteProperty(network, 'nodeSwitches');
  return { ...c, network };
}

/**
 * Every other cable goes where it went. The shared rule spreads single ports over the switches, so
 * that a change of it can reach servers with ports of their own; those then say it themselves.
 */
function withOthersKept(
  before: ProjectConfig,
  after: ProjectConfig,
  /** The one that goes elsewhere on all of them. */
  moved?: { ref: string; to: number },
): ProjectConfig {
  if (!before.network.nodePorts) return after;
  const cablesOf = (c: ProjectConfig, node: number) => {
    const plan = planForNode(c, node, planNetwork(c));
    const cabling = switchCabling(c, plan, node);
    return new Map(uplinksOf(plan).flatMap((l) => l.members.map((m, i) => [m.ref, cabling[l.name]?.[i]] as const))); // prettier-ignore
  };
  let next = after;
  for (const { index: node } of allNodes(after)) {
    if (!before.network.nodePorts[String(node)]) continue;
    const now = cablesOf(next, node);
    for (const [ref, was] of cablesOf(before, node)) {
      const to = ref === moved?.ref ? moved.to : was;
      if (to !== undefined && now.has(ref) && now.get(ref) !== to)
        next = withEntries(next, (n, r) => !(n === String(node) && r === ref), { node, ref, to });
    }
  }
  return next;
}

/** The port goes to this switch on every server; the other ports stay where they are. */
export function withPortOnAll(c: ProjectConfig, node: number, ref: string): ProjectConfig {
  const mine = linkOf(c, node, ref);
  const to = switchOf(c, node, ref);
  if (!mine || to === undefined) return c;
  const plan = planNetwork(c);
  const before = switchCabling(c, plan);
  // A server with ports of its own can have it in another link than the rest.
  const link = uplinksOf(plan).find((l) => l.members.some((m) => m.ref === ref)) ?? mine;
  const at = (before[link.name]?.length === link.members.length ? before[link.name] : switchCabling(c, planForNode(c, node, plan))[link.name])!; // prettier-ignore
  const free = withEntries(c, (_, r) => r !== ref);
  let next = withPortsOn(free, link.members, at.map((s, i) => (link.members[i]!.ref === ref ? to : s))); // prettier-ignore
  // StrataProx spreads the single ports: one that is picked must not send another one elsewhere.
  const after = switchCabling(next, planNetwork(next));
  const pinned = { ...next.network.portSwitch };
  for (const l of uplinksOf(plan))
    if (
      l.name !== link.name &&
      l.members.length === 1 &&
      after[l.name]?.[0] !== before[l.name]?.[0]
    )
      pinned[l.members[0]!.ref] = uplinkOf(before[l.name]![0]!);
  next = { ...next, network: { ...next.network, portSwitch: pinned } };
  return tidy(withOthersKept(c, next, { ref, to }));
}

/** The cable of this port goes to this switch on this server only; null = where the others go. */
export function withServerPortOn(
  c: ProjectConfig,
  node: number,
  ref: string,
  to: number | null,
): ProjectConfig {
  const mine = (n: string, r: string) => !(n === String(node) && r === ref);
  if (to === null) return tidy(withEntries(c, mine));
  const link = linkOf(c, node, ref);
  if (!link) return c;
  const slow = link.members.length === 1 && fitsMaintenance(c, link.members[0]!.speed);
  const like = to === THIRD_SWITCH && onlyForMaintenance(c) && !slow ? withThirdLikeOthers(c) : c;
  const next = withEntries(like, mine, { node, ref, to });
  // As on the others it needs no entry, and once all of them go there, it is the rule.
  if (switchOf(next, node, ref, true) === to) return tidy(withEntries(next, mine));
  const all = allNodes(next).flatMap((n) => switchOf(next, n.index, ref) ?? []);
  return all.every((s) => s === to) ? withPortOnAll(next, node, ref) : tidy(next);
}

/**
 * The cables of these ports go to these switches (null = as StrataProx spreads them), on the servers
 * that share their ports, or on those with ports of their own; all others stay as they are.
 */
export function withCablesTo(
  c: ProjectConfig,
  /** null = those that share their ports. */
  nodes: readonly number[] | null,
  ports: readonly { ref: string }[],
  way: readonly number[] | null,
): ProjectConfig {
  if (nodes === null) return tidy(withOthersKept(c, withPortsOn(c, ports, way)));
  return nodes.reduce(
    (x, node) => ports.reduce((now, p, i) => withServerPortOn(now, node, p.ref, way && way[i % way.length]!), x), // prettier-ignore
    c,
  );
}
