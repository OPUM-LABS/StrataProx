// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import type { ProjectConfig } from './schema.ts';
import { renumberServers, withoutGoneServers } from './serverOrder.ts';

/** Taking particular servers out of a design, and what somebody has set for one. Pure. */

type Config = ProjectConfig;

/** What a design can say about one server alone. */
export const SERVER_PARTS = [
  ...(['name', 'address', 'hardware', 'model', 'disks', 'ports', 'cables', 'card'] as const),
  ...(['storage', 'room', 'rack', 'watts'] as const),
];
export type ServerPart = (typeof SERVER_PARTS)[number];

export const serverCount = (c: Config): number =>
  c.cluster.deployment === 'cluster' ? c.cluster.nodeCount : 1;

/** What was set for this server and goes with it. */
export function serverParts(c: Config, node: number): ServerPart[] {
  const k = String(node);
  const key = `server-${node}`;
  const { network, storage, order, racks, power, cluster, backup, rooms, switchFaces } = c;
  const has = (...records: (Record<string, unknown> | undefined)[]) =>
    records.some((r) => r?.[k] !== undefined);
  const listed = (...records: (Record<string, unknown> | undefined)[]) =>
    records.some((r) => r?.[key] !== undefined);
  const { gpuServers } = backup.features;
  const roomOf = (n: number) => rooms.servers[n - 1] ?? 'a';
  const said: Record<ServerPart, boolean> = {
    name: has(network.naming.own),
    address: has(network.addressing.own, network.addressing.hostIds),
    hardware: has(cluster.compute.nodes),
    model: listed(order?.models, order?.prices, order?.there, order?.exact),
    disks:
      has(storage.ceph.nodes, storage.zfs.nodes, storage.local.nodes) ||
      storage.extra.some((e) => has(e.diskNodes)),
    ports: has(network.nodePorts, network.nodeNicNames, network.nodeSwitches),
    cables: Object.values(switchFaces?.faces ?? {}).some((f) =>
      Object.keys(f?.place ?? {}).some((p) => p.startsWith(`${key}/`) || p === `oob/bmc-${node}`),
    ),
    card: !!gpuServers?.includes(node) && gpuServers.length < serverCount(c),
    // A storage on this server alone.
    storage: storage.extra.some((e) => e.nodes?.length === 1 && e.nodes[0] === node),
    room: roomOf(node) !== roomOf(1),
    rack: listed(racks?.place, racks?.units, racks?.feeds),
    watts: listed(power.watts),
  };
  return SERVER_PARTS.filter((p) => said[p]);
}

/** The order that puts these servers last; the others keep theirs. */
export function goneLast(count: number, gone: readonly number[]): number[] {
  const all = Array.from({ length: count }, (_, i) => i + 1);
  return [...all.filter((n) => !gone.includes(n)), ...all.filter((n) => gone.includes(n))];
}

/** The servers that can be taken away; one is always left. */
export const goneServers = (c: Config, nodes: readonly number[]): number[] => {
  const count = serverCount(c);
  const gone = [...new Set(nodes)].filter((n) => n >= 1 && n <= count);
  return gone.length < count ? gone : [];
};

/**
 * Without these servers and what was set for them. The others keep their names, addresses and
 * everything else, though those behind move up.
 */
export function withoutServers(c: Config, nodes: readonly number[]): Config {
  const gone = goneServers(c, nodes);
  if (gone.length === 0) return c;
  const count = serverCount(c);
  const left = count - gone.length;
  const turned = renumberServers(c, goneLast(count, gone));
  return withoutGoneServers({
    ...turned,
    cluster: {
      ...turned.cluster,
      deployment: left === 1 ? 'standalone' : 'cluster',
      nodeCount: left,
    },
  });
}
