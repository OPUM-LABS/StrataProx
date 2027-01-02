// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import type { ProjectConfig, TrafficRole } from '../model/schema.ts';
import type { NetworkPlan, PlanNic } from './networkGenerator.ts';
import { portCards, type PortCard } from './portPlan.ts';

/**
 * A server's ports beside each other, and every network as a lane under the ports it runs over.
 * Networks that are in the one of another have no lane of their own. Pure.
 */

export interface LanePort {
  nic: PlanNic;
  /** Those that work together have the same. */
  card: PortCard;
}

export interface PortLane {
  /** Its role, or the name of a further bridge. */
  key: string;
  role: TrafficRole | null;
  /** Both networks of Ceph, as long as they are one. */
  ceph: boolean;
  /** What else is in this network; `movable`: it can still get ports of its own. */
  also: { role: TrafficRole; movable: boolean }[];
  card: PortCard;
  movable: boolean;
  /** Its tag; null = none. Undefined where one tag says nothing, as with the bridge of the VMs. */
  vlan?: number | null;
  bridge?: string;
}

export interface PortLanes {
  ports: LanePort[];
  lanes: PortLane[];
  cards: PortCard[];
}

export function portLanes(config: ProjectConfig, plan: NetworkPlan): PortLanes {
  const cards = portCards(config, plan);
  const ports = cards.flatMap((card) => card.ports.map((nic) => ({ nic, card })));
  const lanes = cards.flatMap((card): PortLane[] => {
    const here = new Map<TrafficRole, PortLane>();
    for (const { role, movable } of card.networks) {
      const a = plan.assignments.find((x) => x.role === role && !x.sharesAddressWith);
      const bridge = role === 'vm' ? plan.bridges[0]?.name : undefined;
      here.set(role, {
        ...{ key: role, role, ceph: false, also: [], card, movable },
        ...(bridge ? { bridge } : a ? { vlan: a.vlan } : {}),
      });
    }
    /** The lane a network is in, or that of the network it is in itself. */
    const laneOf = (role: TrafficRole) =>
      here.get(role) ?? [...here.values()].find((l) => l.also.some((x) => x.role === role));
    const put = (role: TrafficRole, movable: boolean, into: TrafficRole) => {
      const [mine, host] = [here.get(role), laneOf(into)];
      if (!host || host === mine) return;
      here.delete(role);
      if (role === 'cephCluster' && host.role === 'cephPublic') host.ceph = true;
      host.also.push({ role, movable }, ...(mine?.also ?? []));
    };
    for (const a of card.along) put(a.role, false, a.with);
    for (const n of card.networks) if (n.inside) put(n.role, n.movable, n.inside);
    const more = card.link?.purposes.includes('bridge') ? card.link.bridge : undefined;
    return [
      ...here.values(),
      ...(more
        ? [{ ...{ key: more, role: null, ceph: false, also: [], card }, movable: false, bridge: more }] // prettier-ignore
        : []),
    ];
  });
  return { ports, lanes, cards };
}

/** With some of the cables pulled: a lane runs on, over fewer ports, or no more. */
export type LaneState = 'up' | 'less' | 'down';

export function laneState({ card }: PortLane, out: ReadonlySet<string>): LaneState {
  const left = card.ports.filter((p) => !out.has(p.ref)).length;
  return left === card.ports.length ? 'up' : left === 0 ? 'down' : 'less';
}

/** What a link carries with the cables that are in, in Gbit/s: a spare port adds nothing. */
export function linkGbps(
  { ports, link }: PortCard,
  out: ReadonlySet<string> = new Set(),
  /** What the port of the switch at the other end allows; `null` = it has no cable. */
  ends: (ref: string) => number | null | undefined = () => undefined,
): number {
  const left = ports.filter((p) => !out.has(p.ref) && ends(p.ref) !== null);
  if (left.length === 0) return 0;
  // Ports of different speeds run at the lowest one.
  const each = Math.min(...left.map((p) => Math.min(p.gbps, ends(p.ref) ?? Infinity)));
  return link?.bondMode === 'active-backup' ? each : each * left.length;
}

/** What it means for this server, the worst first; empty = nobody notices. */
export type PullEffect =
  | 'outOfCluster'
  | 'noStorage'
  | 'vmsOffline'
  | 'noInternet'
  | 'bridgeOffline'
  | 'noManagement'
  | 'oneHeartbeat'
  | 'noBackup'
  /** Only backups and files are on the storage behind it: the VMs run on. */
  | 'noFiles'
  | 'noMoving'
  | 'oneNeighbour';

export function pullEffects(
  { lanes, cards }: PortLanes,
  out: ReadonlySet<string>,
  /** VMs have disks on the storage the network leads to. */
  disksThere = true,
  /** The backups have no network of their own: they go out where the web interface is. */
  backupThere = false,
): PullEffect[] {
  const state = new Map<TrafficRole, LaneState>();
  for (const l of lanes)
    for (const role of [l.role, ...l.also.map((a) => a.role)])
      if (role) state.set(role, laneState(l, out));
  const down = (role: TrafficRole) => state.get(role) === 'down';
  const gone = lanes.filter((l) => l.role === null && laneState(l, out) === 'down');
  const rings = (['corosync0', 'corosync1'] as const).filter((r) => state.has(r));
  const lost = rings.filter(down);
  const all = lost.length > 0 && lost.length === rings.length;
  // Between the servers each cable goes to one neighbour.
  const mesh = cards.some((c) => c.link === null && c.ports.some((p) => out.has(p.ref)) && c.ports.some((p) => !out.has(p.ref))); // prettier-ignore
  const noWay = down('storage') && (!state.has('storage2') || down('storage2'));
  const found: Record<PullEffect, boolean> = {
    outOfCluster: all,
    noStorage: (disksThere && noWay) || down('cephPublic') || down('cephCluster'),
    vmsOffline: down('vm'),
    // A further bridge has a port of its own, straight to the router or on a switch.
    noInternet: gone.some((l) => l.card.link?.to === 'router'),
    bridgeOffline: gone.some((l) => l.card.link?.to !== 'router'),
    noManagement: down('management'),
    oneHeartbeat: lost.length > 0 && !all,
    noFiles: noWay && !disksThere && !down('cephPublic') && !down('cephCluster'),
    noBackup: (down('backup') && !down('management')) || (backupThere && down('management')),
    // Of a server without its cluster nobody asks that.
    noMoving: down('migration') && !all,
    oneNeighbour: mesh,
  };
  return (Object.keys(found) as PullEffect[]).filter((k) => found[k]);
}
