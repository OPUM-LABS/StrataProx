// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { inManagement } from '../model/maintenance.ts';
import type { ProjectConfig } from '../model/schema.ts';
import { containsIp } from '../lib/ipv4.ts';
import { qdeviceFailsWith, serversAt, siteRoom, switchRoom } from '../model/derive.ts';
import {
  allSwitches,
  networkSwitches,
  onlyForMaintenance,
  switchId,
  THIRD_SWITCH,
} from '../model/switches.ts';
import { peerPairs, plainLinks } from './cables.ts';
import { planForNode, type NetworkPlan } from './networkGenerator.ts';
import { allNodes } from './networkRenderer.ts';
import type { PortVlans, VlansAt } from './portVlans.ts';
import type { SwitchFace } from './switchFaces.ts';
import { qdeviceSwitches, serverCablings, switchCabling } from './switchFailure.ts';
import type { TrafficRole } from '../model/schema.ts';

/**
 * The switches as one network: which of them have a way to each other, over how many others it may
 * go, and which networks have to run on the cables between them. Pure.
 */

/** Two switches with at least one cable between them. */
export type SwitchPair = readonly [number, number];
export const switchPairs = (config: ProjectConfig): SwitchPair[] => [
  ...peerPairs(config),
  ...plainLinks(config).map((l) => l.pair),
];

/** Every switch that is reached from this one over the cables between them. */
export function reachedFrom(pairs: readonly SwitchPair[], from: number): Set<number> {
  const out = new Set([from]);
  for (const at of out)
    for (const [a, b] of pairs) {
      if (a === at) out.add(b);
      if (b === at) out.add(a);
    }
  return out;
}

/** The switches in groups that have a way to each other, without those that are down. */
export function islandsOf(config: ProjectConfig, down: readonly number[] = []): number[][] {
  const left = allSwitches(config).filter((i) => !down.includes(i));
  const pairs = switchPairs(config).filter((p) => p.every((i) => left.includes(i)));
  const seen = new Set<number>();
  return left.flatMap((i) => {
    if (seen.has(i)) return [];
    const group = [...reachedFrom(pairs, i)].sort((a, b) => a - b);
    group.forEach((x) => seen.add(x));
    return [group];
  });
}

/**
 * Whether a network has to run on the cable between two switches: something is in it on this side
 * and something on the other, however many switches lie between. `holders`: where it is.
 */
export function runsBetween(
  pairs: readonly SwitchPair[],
  [a, b]: SwitchPair,
  holders: ReadonlySet<number>,
): boolean {
  const rest = pairs.filter(([x, y]) => !((x === a && y === b) || (x === b && y === a)));
  const [here, there] = [reachedFrom(rest, a), reachedFrom(rest, b)];
  const mine = [...holders].filter((i) => here.has(i));
  const others = [...holders].filter((i) => there.has(i));
  // In a ring both ways lead to all of them: the cable is one of the ways between two.
  return mine.some((i) => others.some((x) => x !== i));
}

export interface Apart {
  /** The switches without a way to the first group. */
  switches: number[];
  /** The VLANs that are on both sides; empty = only something of the user's own is cut off. */
  vlans: (number | 'native')[];
}

const listOf = (v: PortVlans) => [...(v.untagged === null ? [] : [v.untagged]), ...v.tagged];

/**
 * Switches with something plugged in and no way to the others, although it needs one. The switch
 * for remote maintenance alone stands apart on purpose.
 */
export function switchesApart(
  config: ProjectConfig,
  faces: readonly SwitchFace[],
  vlans: VlansAt,
): Apart[] {
  const islands = islandsOf(config);
  if (islands.length < 2) return [];
  const faceOf = (i: number) => faces.find((f) => f.id === switchId(i));
  const on = (group: readonly number[]) =>
    new Set(
      group.flatMap((i) =>
        (faceOf(i)?.cables ?? [])
          .filter((c) => c.of !== 'peer')
          .flatMap((c) => {
            const v = vlans.get(switchId(i))?.get(c.key);
            return v ? listOf(v) : [];
          }),
      ),
    );
  const [first, ...others] = islands
    // … unless it is in the network of the management: then it has to reach the servers.
    .filter(
      (g) =>
        !(
          onlyForMaintenance(config) &&
          !inManagement(config) &&
          g.length === 1 &&
          g[0] === THIRD_SWITCH
        ),
    )
    .map((switches) => ({ switches, vlans: on(switches) }));
  const seen = new Set(first?.vlans);
  return others.flatMap(({ switches, vlans: here }) => {
    const shared = [...here].filter((v) => seen.has(v));
    here.forEach((v) => seen.add(v));
    const own = switches.some((i) => faceOf(i)?.cables.some((c) => c.of === 'own'));
    return shared.length > 0 || own ? [{ switches, vlans: shared }] : [];
  });
}

const VITAL = ['vm', 'cephPublic', 'cephCluster', 'storage', 'management', 'migration'] as const;
export interface CutOff {
  /** Servers that no longer reach the others in this network, though a cable of theirs is left. */
  role: (typeof VITAL)[number] | 'corosync';
  nodes: number[];
}

/**
 * Servers that lose the others because no way is left between their switches, while these are down.
 * One without any cable left is not among them: that is said for its ports.
 */
export function cutOffServers(
  config: ProjectConfig,
  plan: NetworkPlan,
  down: readonly number[] = [],
): CutOff[] {
  const nodes = allNodes(config);
  if (nodes.length < 2) return [];
  const islands = islandsOf(config, down);
  if (islands.length < 2) return [];
  const servers = serverCablings(config, plan);
  type Server = (typeof servers)[number];
  /** The groups of switches it still reaches in this network. */
  const reached = (s: Server, role: TrafficRole): number[] => {
    const link = s.plan.assignments.find((a) => a.role === role)?.link;
    const at = (link && s.cabling[link]) || [];
    return islands.flatMap((g, i) => (at.some((x) => g.includes(x)) ? [i] : []));
  };
  /** Those outside of the largest group that still finds each other. */
  const alone = (ways: readonly ((s: Server) => number[])[]): number[] => {
    const left = servers.filter((s) => ways.some((w) => w(s).length > 0));
    const groups: Server[][] = [];
    for (const s of left) {
      const meets = (x: Server) => ways.some((w) => w(x).some((i) => w(s).includes(i)));
      const mine = groups.filter((g) => g.some(meets));
      const rest = groups.filter((g) => !mine.includes(g));
      groups.splice(0, groups.length, ...rest, [...mine.flat(), s]);
    }
    const most = groups.toSorted((a, b) => b.length - a.length)[0];
    return left.filter((s) => !most?.includes(s)).map((s) => s.index);
  };
  const rings = alone([(s) => reached(s, 'corosync0'), (s) => reached(s, 'corosync1')]);
  return [
    ...(rings.length > 0 ? [{ role: 'corosync' as const, nodes: rings }] : []),
    ...VITAL.flatMap((role) => {
      const cut = alone([(s) => reached(s, role)]);
      return cut.length > 0 ? [{ role, nodes: cut }] : [];
    }),
  ];
}

/** The network the servers ask the QDevice over: that of its address, or else that of the management. */
export const qdeviceNet = (config: ProjectConfig, plan: NetworkPlan) => {
  const address = config.cluster.qdeviceAddress;
  return plan.assignments.find((a) => a.hostAddressed && address !== '' && containsIp(a.subnet, address)) ?? plan.assignments.find((a) => a.role === 'management'); // prettier-ignore
};

/**
 * Whether a server that is left still reaches the QDevice: only then its votes count. The votes go
 * over the network its address is in, or else over that of the management, where the way out is.
 */
export function qdeviceReached(
  config: ProjectConfig,
  plan: NetworkPlan,
  { down = [], lost = [] }: { down?: readonly number[]; lost?: readonly number[] },
): boolean {
  const home = qdeviceSwitches(config).filter((i) => !down.includes(i));
  if (home.length === 0) return false;
  const pairs = switchPairs(config).filter((p) => !p.some((i) => down.includes(i)));
  // Switches without a cable between them are told apart by a finding of their own.
  const whole = islandsOf(config).length === 1;
  const near = new Set(home.flatMap((i) => [...reachedFrom(pairs, i)]));
  const link = qdeviceNet(config, plan)?.link;
  if (!link) return true;
  return allNodes(config).some((n) => {
    if (lost.includes(n.index)) return false;
    const at = switchCabling(config, planForNode(config, n.index, plan), n.index)[link];
    // On the mesh, or nowhere in the plan: no switch takes it away.
    if (!at || at.length === 0) return true;
    return at.some((i) => !down.includes(i) && (!whole || near.has(i)));
  });
}

/** The votes of the QDevice that are missing when these switches fail and these servers are cut off. */
export function qdeviceVotesGone(
  config: ProjectConfig,
  plan: NetworkPlan,
  down: readonly number[],
  lost: readonly number[],
): number {
  const { hasQDevice, qdeviceVotes } = plan.derived;
  return hasQDevice && !qdeviceReached(config, plan, { down, lost }) ? qdeviceVotes : 0;
}

/** The votes of the QDevice that are missing when this room fails. */
export function qdeviceVotesLost(config: ProjectConfig, plan: NetworkPlan, site: 0 | 1): number {
  const { hasQDevice, qdeviceVotes } = plan.derived;
  if (!hasQDevice) return 0;
  const room = siteRoom(site);
  const down = networkSwitches(config).filter((i) => switchRoom(config, i) === room);
  const gone = qdeviceFailsWith(config, room) || !qdeviceReached(config, plan, { down, lost: serversAt(config, site) }); // prettier-ignore
  return gone ? qdeviceVotes : 0;
}
