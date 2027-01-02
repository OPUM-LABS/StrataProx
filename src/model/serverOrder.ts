// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { ipToInt, parseCidr } from '../lib/ipv4.ts';
import { hostName, numberedName, patternName } from './naming.ts';
import type { OrderConfig, ProjectConfig, RacksConfig, SwitchFacesConfig, TrafficRole } from './schema.ts'; // prettier-ignore

/**
 * The order of the servers. A plan counts them from 1, and what belongs to one of them hangs on
 * its number: its name, addresses, ports, disks and room. To take any server out of a cluster,
 * it is first moved to the end; the cluster described stays exactly the same. Pure.
 */

const countOf = (c: ProjectConfig) =>
  c.cluster.deployment === 'cluster' ? c.cluster.nodeCount : 1;

/** Host part of server `node`'s addresses: its own, else counted from the first one. */
export const hostIdOf = (config: ProjectConfig, node: number): number =>
  config.network.addressing.hostIds?.[String(node)] ??
  config.network.addressing.firstHostId + node - 1;

/** For every place from 1 on, the number the server there had; `node` goes last. */
export const movedLast = (count: number, node: number): number[] => [
  ...Array.from({ length: count }, (_, i) => i + 1).filter((n) => n !== node),
  node,
];
/** The order that undoes another one. */
export const inverse = (order: readonly number[]): number[] =>
  order.map((_, i) => order.indexOf(i + 1) + 1);

/** The order of a change's servers with the leaving one back in its place. */
export const orderBefore = (count: number, moved: number | undefined): number[] =>
  moved ? inverse(movedLast(count, moved)) : Array.from({ length: count }, (_, i) => i + 1);

/** A record by server number, in the new order; numbers beyond the servers stay. */
export function renumberRecord<T>(
  record: Readonly<Record<string, T>>,
  order: readonly number[],
): Record<string, T> {
  const out: Record<string, T> = {};
  const keys = Object.keys(record).map((k) => {
    const at = order.indexOf(Number(k));
    return [at < 0 ? Number(k) : at + 1, k] as const;
  });
  for (const [to, from] of keys.sort((a, b) => a[0] - b[0])) out[String(to)] = record[from]!;
  return out;
}

/** Ticks and results of one server end with `@` and its number. */
export function renumberKeys<T>(
  record: Readonly<Record<string, T>>,
  order: readonly number[],
): Record<string, T> {
  return Object.fromEntries(
    Object.entries(record).map(([key, value]) => {
      const m = /^(.*)@(\d+)$/.exec(key);
      const at = m ? order.indexOf(Number(m[2])) : -1;
      return [at < 0 ? key : `${m![1]}@${at + 1}`, value];
    }),
  );
}

/** Entries by server (`server-<number>`) among others; null = the server is gone. */
const byServer = <T>(r: Record<string, T>, to: (node: number) => number | null) =>
  Object.fromEntries(
    Object.entries(r).flatMap(([key, v]) => {
      const [, node, rest = ''] = /^server-(\d+)(#.*)?$/.exec(key) ?? [];
      const now = node === undefined ? null : to(Number(node));
      return node === undefined ? [[key, v]] : now === null ? [] : [[`server-${now}${rest}`, v]];
    }),
  ) as Record<string, T>;

/** What the order list says about servers with a model of their own. */
function orderWith(order: OrderConfig, to: (node: number) => number | null): OrderConfig {
  const next = { ...order };
  if (next.models) next.models = byServer(next.models, to);
  if (next.prices) next.prices = byServer(next.prices, to);
  if (next.there) next.there = byServer(next.there, to);
  if (next.exact) next.exact = byServer(next.exact, to);
  if (next.ordered) next.ordered = byServer(next.ordered, to);
  if (next.sent) next.sent = byServer(next.sent, to);
  if (next.serversHold) next.serversHold = byServer(next.serversHold, to);
  if (next.serversThere)
    next.serversThere = next.serversThere.flatMap((n) => to(n) ?? []).sort((a, b) => a - b);
  return next;
}

/** What is said about the servers in the racks. */
function racksWith(racks: RacksConfig, to: (node: number) => number | null): RacksConfig {
  const next = { ...racks };
  const turn = <T>(r: Record<string, T>): Record<string, T> => byServer(r, to);
  if (racks.units) next.units = turn(racks.units);
  if (racks.feeds) next.feeds = turn(racks.feeds);
  if (racks.place) next.place = turn(racks.place);
  return next;
}

/** The same for the ports of the switches: `server-<number>/<port>`, `oob/bmc-<number>`. */
function facesWith(all: SwitchFacesConfig, to: (node: number) => number | null): SwitchFacesConfig {
  const next = structuredClone(all);
  for (const face of Object.values(next.faces))
    if (face?.place)
      face.place = Object.fromEntries(
        Object.entries(face.place).flatMap(([key, port]) => {
          const m = /^(server-|oob\/bmc-)(\d+)(\/.*)?$/.exec(key);
          if (!m) return [[key, port]];
          const now = to(Number(m[2]));
          return now === null ? [] : [[`${m[1]}${now}${m[3] ?? ''}`, port]];
        }),
      );
  return next;
}

/** The same servers in another order: each keeps its name, addresses and everything else. */
export function renumberServers(config: ProjectConfig, order: readonly number[]): ProjectConfig {
  if (order.every((n, i) => n === i + 1)) return config;
  const next = structuredClone(config);
  const { network, storage, cluster, rooms } = next;
  const turn = <T>(r: Record<string, T> | undefined) => r && renumberRecord(r, order);

  if (rooms.servers.length > 0)
    rooms.servers = [
      ...order.map((n) => config.rooms.servers[n - 1] ?? 'a'),
      ...config.rooms.servers.slice(order.length),
    ];
  if (cluster.compute.nodes) cluster.compute.nodes = turn(cluster.compute.nodes)!;
  if (storage.ceph.nodes) storage.ceph.nodes = turn(storage.ceph.nodes)!;
  if (storage.ceph.mons)
    storage.ceph.mons = storage.ceph.mons
      .map((n) => order.indexOf(n) + 1 || n)
      .sort((a, b) => a - b);
  for (const e of storage.extra) {
    if (e.nodes) e.nodes = e.nodes.map((n) => order.indexOf(n) + 1 || n).sort((a, b) => a - b);
    if (e.diskNodes) e.diskNodes = turn(e.diskNodes)!;
  }
  if (storage.mainNodes)
    storage.mainNodes = storage.mainNodes
      .map((n) => order.indexOf(n) + 1 || n)
      .sort((a, b) => a - b);
  if (storage.zfs.nodes) storage.zfs.nodes = turn(storage.zfs.nodes)!;
  if (storage.local.nodes) storage.local.nodes = turn(storage.local.nodes)!;
  if (network.nodePorts) network.nodePorts = turn(network.nodePorts)!;
  if (network.nodeNicNames) network.nodeNicNames = turn(network.nodeNicNames)!;
  if (network.noCable) network.noCable = turn(network.noCable)!;
  if (network.sockets) network.sockets = turn(network.sockets)!;
  if (network.nodeSwitches) network.nodeSwitches = turn(network.nodeSwitches)!;
  if (next.racks)
    next.racks = racksWith(next.racks, (n) => {
      const at = order.indexOf(n);
      return at < 0 ? n : at + 1;
    });
  if (next.power.watts)
    next.power.watts = byServer(next.power.watts, (n) => order.indexOf(n) + 1 || n);
  if (next.switchFaces)
    next.switchFaces = facesWith(next.switchFaces, (n) => order.indexOf(n) + 1 || n);
  if (next.order) next.order = orderWith(next.order, (n) => order.indexOf(n) + 1 || n);
  const { features } = next.backup;
  if (features.gpuServers)
    features.gpuServers = features.gpuServers
      .map((n) => order.indexOf(n) + 1 || n)
      .sort((a, b) => a - b);
  const { addressing, naming } = network;
  if (addressing.own) addressing.own = turn(addressing.own)!;

  // What followed from the number is written down, where the new number would give another one.
  const count = order.length;
  const beyond = <T>(r: Record<string, T> | undefined) =>
    Object.fromEntries(Object.entries(r ?? {}).filter(([k]) => Number(k) > count));
  naming.own = beyond(config.network.naming.own);
  const hostIds: Record<string, number> = beyond(config.network.addressing.hostIds);
  order.forEach((old, i) => {
    const key = String(i + 1);
    const name = hostName(config, old);
    if (patternName(next, i + 1) !== name) naming.own[key] = name;
    const id = hostIdOf(config, old);
    if (addressing.firstHostId + i !== id) hostIds[key] = id;
  });
  if (Object.keys(hostIds).length > 0) addressing.hostIds = hostIds;
  else delete addressing.hostIds;
  return next;
}

/** Forgets what belongs to servers the cluster no longer has. */
export function withoutGoneServers(config: ProjectConfig): ProjectConfig {
  const count = countOf(config);
  const next = structuredClone(config);
  const keep = <T>(r: Record<string, T>) =>
    Object.fromEntries(Object.entries(r).filter(([k]) => Number(k) <= count));
  const { network, storage, cluster, rooms } = next;
  rooms.servers = rooms.servers.slice(0, count);
  if (cluster.compute.nodes) cluster.compute.nodes = keep(cluster.compute.nodes);
  if (storage.ceph.nodes) storage.ceph.nodes = keep(storage.ceph.nodes);
  if (storage.ceph.mons) storage.ceph.mons = storage.ceph.mons.filter((n) => n <= count);
  if (network.nodePorts) network.nodePorts = keep(network.nodePorts);
  if (network.nodeNicNames) network.nodeNicNames = keep(network.nodeNicNames);
  if (network.noCable) network.noCable = keep(network.noCable);
  if (network.sockets) network.sockets = keep(network.sockets);
  if (network.nodeSwitches) network.nodeSwitches = keep(network.nodeSwitches);
  network.naming.own = keep(network.naming.own);
  // A later server with the number must not come with them. A storage that was only there is gone.
  if (storage.zfs.nodes) storage.zfs.nodes = keep(storage.zfs.nodes);
  if (storage.local.nodes) storage.local.nodes = keep(storage.local.nodes);
  storage.extra = storage.extra
    .map((e) => (e.nodes ? { ...e, nodes: e.nodes.filter((n) => n <= count) } : e))
    .map((e) => (e.diskNodes ? { ...e, diskNodes: keep(e.diskNodes) } : e))
    .filter((e) => e.nodes?.length !== 0);
  if (storage.mainNodes) {
    storage.mainNodes = storage.mainNodes.filter((n) => n <= count);
    if (storage.mainNodes.length === 0) delete storage.mainNodes;
  }
  if (next.racks) next.racks = racksWith(next.racks, (n) => (n <= count ? n : null));
  if (next.power.watts) next.power.watts = byServer(next.power.watts, (n) => (n <= count ? n : null)); // prettier-ignore
  if (next.switchFaces)
    next.switchFaces = facesWith(next.switchFaces, (n) => (n <= count ? n : null));
  if (next.order) next.order = orderWith(next.order, (n) => (n <= count ? n : null));
  const { features } = next.backup;
  if (features.gpuServers) {
    features.gpuServers = features.gpuServers.filter((n) => n <= count);
    // The only one with a card is gone: missing would mean that all have one.
    if (features.gpuServers.length === 0) {
      delete features.gpuServers;
      features.gpuPassthrough = false;
    }
  }
  const { addressing } = network;
  if (addressing.own) addressing.own = keep(addressing.own);
  if (addressing.hostIds) {
    addressing.hostIds = keep(addressing.hostIds);
    if (Object.keys(addressing.hostIds).length === 0) delete addressing.hostIds;
  }
  return next;
}

/**
 * With another number of servers in an open change (`was`: so many before this edit): a storage
 * that is only on servers which leave goes with them, instead of being on all others. It is back
 * with its first server. `before`: the cluster as it runs.
 */
export function withStoragesOfServers(
  config: ProjectConfig,
  before: ProjectConfig,
  was: number,
): ProjectConfig {
  const count = countOf(config);
  const all = (nodes: number[] | undefined, from: number) =>
    !!nodes?.length && nodes.every((n) => n > from);
  const { extra } = config.storage;
  const left = extra.filter((e) => !all(e.nodes, count));
  const back = before.storage.extra.filter(
    (e) => all(e.nodes, was) && !all(e.nodes, count) && !extra.some((x) => x.id === e.id),
  );
  if (left.length === extra.length && back.length === 0) return config;
  return { ...config, storage: { ...config.storage, extra: [...left, ...back] } };
}

/** Of a /24, the usual size. */
const MAX_HOST_ID = 254;

/** Records by server number or `…@number` without the servers that are gone. */
export const withoutGoneKeys = <T>(record: Readonly<Record<string, T>>, count: number) =>
  Object.fromEntries(
    Object.entries(record).filter(([k]) => {
      const n = Number(/^(\d+)$|@(\d+)$/.exec(k)?.slice(1).find(Boolean) ?? 0);
      return n <= count;
    }),
  );

/**
 * New servers behind number `from` with a name and addresses no other server has: after a
 * server in the middle has left, the next number of the pattern may still be in use.
 */
export function withFreeServers(config: ProjectConfig, from: number): ProjectConfig {
  const count = countOf(config);
  let next = config;
  for (let node = from + 1; node <= count; node++) {
    const others = Array.from({ length: count }, (_, i) => i + 1).filter((n) => n < node);
    const names = new Set(others.map((n) => hostName(next, n)));
    const { own, vlans } = next.network.addressing;
    // The number is the same in every network, so it has to be free in each of them.
    const ids = new Set(
      others.flatMap((n) => [
        hostIdOf(next, n),
        ...Object.entries(own?.[String(n)] ?? {}).flatMap(([role, ip]) => {
          const subnet = vlans[role as TrafficRole]?.subnet;
          return ip && subnet ? [ipToInt(ip) - parseCidr(subnet).network] : [];
        }),
      ]),
    );
    if (!names.has(hostName(next, node)) && !ids.has(hostIdOf(next, node))) continue;
    const { firstHostId } = next.network.addressing;
    let n = node;
    while (names.has(numberedName(next, node, n)) || ids.has(firstHostId + n - 1)) n++;
    let id = firstHostId + n - 1;
    // Past the last address of the usual subnet: one below the first server.
    if (id > MAX_HOST_ID) for (id = firstHostId - 1; id > 1 && ids.has(id);) id--;
    next = structuredClone(next);
    next.network.naming.own[String(node)] = numberedName(next, node, n);
    next.network.addressing.hostIds = {
      ...next.network.addressing.hostIds,
      [String(node)]: Math.max(1, id),
    };
  }
  return next;
}
