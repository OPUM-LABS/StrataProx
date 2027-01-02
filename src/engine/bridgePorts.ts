// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import type { Guest } from '../model/guests.ts';
import type { PortLink, ProjectConfig } from '../model/schema.ts';
import { configForNode } from '../model/nicNames.ts';
import { mainBridge } from './mainBridge.ts';
import { moveBridge } from './moreBridges.ts';
import { planForNode, planNetwork, type NetworkPlan } from './networkGenerator.ts';
import { allNodes } from './networkRenderer.ts';
import { moveNetwork } from './portPlan.ts';
import type { Locale } from '../i18n/types.ts';
import { usesOf } from './networkUse.ts';
import { portSets, serverVlans, withLinks, type PortsOf } from './serverPorts.ts';

/** The port of a bridge on each kind of server, and what runs through it. Pure. */

export interface BridgePlace {
  at: PortsOf;
  hosts: string[];
  /** A port of the bond or port it is on; null = on none. */
  now: string | null;
  /** Where it can go: ports another bridge has are not free. */
  options: { ref: string; name: string; kind: 'bond' | 'port'; uses: string[] }[];
}

export function bridgePlaces(c: ProjectConfig, name: string, locale: Locale = 'en'): BridgePlace[] {
  const base = planNetwork(c);
  const hosts = new Map(allNodes(c).map((n) => [n.index, n.hostname]));
  return portSets(c).map((at) => {
    const plan = planForNode(c, at.nodes[0]!, base);
    const { links } = plan;
    const free = links.filter((l) => !l.bridge || l.bridge === name);
    return {
      at,
      hosts: at.nodes.flatMap((n) => hosts.get(n) ?? []),
      now: links.find((l) => l.bridge === name)?.members[0]?.ref ?? null,
      options: free.map((l) => ({
        ref: l.members[0]!.ref,
        name: l.name,
        kind: l.kind === 'bond' ? 'bond' : 'port',
        uses: usesOf(c, plan, l, locale),
      })),
    };
  });
}

/** The bridge on the ports with `ref`, on these servers; null = on none (not the main one). */
export function withBridgeOn(
  c: ProjectConfig,
  at: PortsOf,
  name: string,
  ref: string | null,
): ProjectConfig {
  if (name === mainBridge(c)) {
    if (ref === null) return c;
    // Another bridge that was there gives way.
    const off = (l: PortLink): PortLink => {
      const next = { ...l };
      if (l.ports.includes(ref)) delete next.bridge;
      return next;
    };
    return withLinks(c, at, (v) => moveNetwork(v, 'vm', ref)?.map(off));
  }
  return at.own
    ? at.nodes.reduce((x, node) => moveBridge(x, name, ref, node), c)
    : moveBridge(c, name, ref);
}

/**
 * The VLANs that run through a bridge, on whichever server: the one without a tag first, `native`
 * where it has no number. Null = it has no port, so nothing leaves the server.
 */
export function bridgeVlans(
  c: ProjectConfig,
  base: NetworkPlan,
  name: string,
): (number | 'native')[] | null {
  let plain: number | 'native' | null = null;
  const tagged = new Set<number>();
  let found = false;
  for (const at of portSets(c)) {
    const plan = planForNode(c, at.nodes[0]!, base);
    const link = plan.links.find((l) => l.bridge === name);
    if (!link) continue;
    found = true;
    const list = serverVlans(at.own ? configForNode(c, at.nodes[0]!) : c, plan, link.members[0]!.ref, []); // prettier-ignore
    const untagged = list.find((v) => v.as === 'untagged')?.vlan;
    plain ??= untagged ?? null;
    for (const v of list) if (v.as === 'tagged' && typeof v.vlan === 'number') tagged.add(v.vlan);
  }
  if (!found) return null;
  return [...(plain === null ? [] : [plain]), ...[...tagged].sort((a, b) => a - b)];
}

/**
 * Guests on a bridge without a tag although its port has no default VLAN: what they send ends at
 * the switch. A port nobody said anything about is not meant.
 */
export function guestsWithoutVlan(
  c: ProjectConfig,
  base: NetworkPlan,
  name: string,
  guests: readonly Guest[],
): Guest[] {
  const none = portSets(c).some((at) => {
    const plan = planForNode(c, at.nodes[0]!, base);
    const link = plan.links.find((l) => l.bridge === name);
    return link?.native === null && !link.open && !plan.assignments.some((a) => a.link === link.name && a.vlan === null); // prettier-ignore
  });
  if (!none || !c.network.switch.vlan8021q) return [];
  return guests.filter((g) => g.network === name || g.nets.some((n) => n.network === name));
}
