// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { configForNode, namedNics, nodesWithOwnPorts } from '../model/nicNames.ts';
import { cablesWithoutRow } from '../model/order.ts';
import { MAX_NIC_GROUPS, type NicGroup, type ProjectConfig } from '../model/schema.ts';
import { withStorageKept } from './portPlan.ts';

/**
 * Servers with other ports than the rest: an older one, or one of another make. Each begins with
 * what all of them have, so that nothing moves until a row of it is changed. Pure.
 */

/** A further row begins like this. */
export const DEFAULT_NIC_GROUP: NicGroup = { count: 2, speed: '10G' };

type Config = ProjectConfig;
type OwnPorts = NonNullable<Config['network']['nodePorts']>[string];

const clean = <T extends object>(o: T): T =>
  Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined)) as T;
const withNetwork = (
  c: Config,
  patch: { [K in keyof Config['network']]?: Config['network'][K] | undefined },
): Config => ({
  // prettier-ignore
  ...c,
  network: clean({ ...c.network, ...patch }) as Config['network'],
});
const filled = <T extends object>(o: T): T | undefined =>
  Object.keys(o).length > 0 ? o : undefined;
const withoutKey = <T>(o: Record<string, T> | undefined, key: string) =>
  o && filled(Object.fromEntries(Object.entries(o).filter(([k]) => k !== key)));

const serverCount = (c: Config) => (c.cluster.deployment === 'cluster' ? c.cluster.nodeCount : 1);

/** What makes two servers alike here: rows and cables, not what the ports are called. */
const looks = (own: OwnPorts): string =>
  JSON.stringify([
    own.nicGroups.map((g) => [g.count, g.speed, g.rdma ?? false]),
    Object.entries(own.cables ?? {}).sort(([a], [b]) => a.localeCompare(b)),
  ]);

/** The servers with ports of their own, those with the same ones together, by their number. */
/** Two of them can look the same by chance: what is bought is told by how they look. */
export function ownPortGroups(c: Config): { nodes: number[]; nicGroups: NicGroup[] }[] {
  const out = new Map<string, { nodes: number[]; nicGroups: NicGroup[] }>();
  for (const node of nodesWithOwnPorts(c)) {
    const own = c.network.nodePorts![String(node)]!;
    const known = out.get(looks(own));
    if (known) known.nodes.push(node);
    else out.set(looks(own), { nodes: [node], nicGroups: own.nicGroups });
  }
  return [...out.values()];
}

/** The servers that share the common ports. */
export function sharedPortNodes(c: Config): number[] {
  const own = new Set(nodesWithOwnPorts(c));
  return Array.from({ length: serverCount(c) }, (_, i) => i + 1).filter((n) => !own.has(n));
}

const nameless = (g: NicGroup): NicGroup => {
  const next = { ...g };
  delete next.names;
  return next;
};

const withOwn = (c: Config, node: number, own: OwnPorts): Config =>
  withNetwork(c, { nodePorts: { ...c.network.nodePorts, [String(node)]: clean(own) } });

/**
 * This server gets ports of its own: a copy of what it has now, with its names, or of what the
 * server `like` has, whose names are its own.
 */
export function withOwnPorts(c: Config, node: number, like?: number): Config {
  const key = String(node);
  const model = like === undefined ? undefined : c.network.nodePorts?.[String(like)];
  if (c.network.nodePorts?.[key] && !model) return c;
  if (model) {
    const nicGroups = model.nicGroups.map(nameless);
    // Which cable goes where was said for other ports.
    return withOwn(
      withoutRefs(c, node, () => false),
      node,
      { ...structuredClone(model), nicGroups },
    );
  }
  const names = namedNics(c, node);
  const nicGroups = c.network.nicGroups.map((g, group): NicGroup => {
    const mine = names.filter((n) => n.group === group).sort((a, b) => a.position - b.position);
    const rest = nameless(g);
    return mine.some((n) => n.custom)
      ? { ...rest, names: mine.map((n) => (n.custom ? n.name : '')) }
      : rest;
  });
  const next = withNetwork(c, { nodeNicNames: withoutKey(c.network.nodeNicNames, key) });
  const { portLayout, cables } = structuredClone({ portLayout: c.network.portLayout, cables: c.network.cables }); // prettier-ignore
  // Which sockets the servers have was said of this one as well.
  const jack = c.network.jacks?.servers;
  return withOwn(next, node, { apart: node, nicGroups, ...(portLayout && { portLayout }), ...(cables && { cables }), ...(jack && { jack }) }); // prettier-ignore
}

/** What was said about single ports of this server, only for those that `stay`. */
function withoutRefs(c: Config, node: number, stay: (ref: string) => boolean): Config {
  return mapRefs(c, node, (ref) => (stay(ref) ? ref : null));
}

/** The same with other references: a row that goes moves those after it. */
export function mapRefs(c: Config, node: number, map: (ref: string) => string | null): Config {
  const key = String(node);
  const { noCable, nodeSwitches } = c.network;
  const refs = (noCable?.[key] ?? []).flatMap((r) => map(r) ?? []);
  const switches = Object.fromEntries(
    Object.entries(nodeSwitches?.[key] ?? {}).flatMap(([r, id]) => {
      const to = map(r);
      return to === null ? [] : [[to, id] as const];
    }),
  );
  const next = withNetwork(c, {
    noCable: filled({ ...withoutKey(noCable, key), ...(refs.length > 0 && { [key]: refs }) }),
    nodeSwitches: filled({ ...withoutKey(nodeSwitches, key), ...(filled(switches) && { [key]: switches }) }), // prettier-ignore
  });
  const start = `server-${node}/`;
  const places = (place: Record<string, number>) =>
    Object.fromEntries(
      Object.entries(place).flatMap(([k, port]) => {
        if (!k.startsWith(start)) return [[k, port] as const];
        const to = map(k.slice(start.length));
        return to === null ? [] : [[start + to, port] as const];
      }),
    );
  const { drawn } = next.network.switch;
  if (drawn)
    next.network.switch = {
      ...next.network.switch,
      drawn: Object.fromEntries(
        Object.entries(drawn).map(([id, d]) => [id, { ...d, place: places(d.place) }]),
      ),
    };
  if (!c.switchFaces) return next;
  const faces = Object.fromEntries(
    Object.entries(c.switchFaces.faces).map(([id, face]) => [
      id,
      face?.place
        ? {
            ...face,
            place: places(face.place),
          }
        : face,
    ]),
  );
  return { ...next, switchFaces: { ...c.switchFaces, faces } };
}

/** This server has the ports of the others again; a port that is the same keeps name and place. */
export function withSharedPorts(c: Config, node: number): Config {
  const key = String(node);
  const own = c.network.nodePorts?.[key];
  if (!own) return c;
  const same = (group: number, position: number) =>
    own.nicGroups[group]?.speed === c.network.nicGroups[group]?.speed &&
    position < (c.network.nicGroups[group]?.count ?? 0) &&
    position < own.nicGroups[group]!.count;
  const names = c.network.nicGroups.map((g, group) =>
    Array.from({ length: g.count }, (_, i) => {
      const name = (same(group, i) && own.nicGroups[group]!.names?.[i]) || '';
      return name === (g.names?.[i] ?? '') ? '' : name;
    }),
  );
  for (const g of names) while (g.at(-1) === '') g.pop();
  while (names.at(-1)?.length === 0) names.pop();
  const next = withNetwork(c, {
    nodePorts: withoutKey(c.network.nodePorts, key),
    nodeNicNames: filled({ ...withoutKey(c.network.nodeNicNames, key), ...(names.length > 0 && { [key]: names }) }), // prettier-ignore
  });
  return withoutRefs(next, node, (ref) => {
    const [group, position] = ref.split('.').map(Number) as [number, number];
    return same(group, position);
  });
}

/** Changes the ports of these servers, each of its own; the names stay with their server. */
const onEach = (
  c: Config,
  nodes: readonly number[],
  edit: (own: OwnPorts, c: Config, node: number) => Config,
): Config =>
  // prettier-ignore
  nodes.reduce((x, node) => {
    const own = x.network.nodePorts?.[String(node)];
    return own ? edit(own, x, node) : x;
  }, c);

export const withOwnRow = (
  c: Config,
  nodes: readonly number[],
  index: number,
  patch: Partial<NicGroup>,
): Config =>
  onEach(c, nodes, (own, x, node) => {
    const nicGroups = own.nicGroups.map((g, i) => (i === index ? { ...g, ...patch } : g));
    const next = withOwn(x, node, { ...own, nicGroups });
    if (!patch.speed) return next;
    // As for the shared ones: storage does not lose the fast ports to the guests by that.
    const { portLayout } = withStorageKept(configForNode(x, node), configForNode(next, node)).network; // prettier-ignore
    return withOwn(next, node, { ...own, nicGroups, ...(portLayout && { portLayout }) });
  });

export const withMoreOwnRow = (c: Config, nodes: readonly number[]): Config =>
  onEach(c, nodes, (own, x, node) =>
    own.nicGroups.length >= MAX_NIC_GROUPS
      ? x
      : withOwn(x, node, { ...own, nicGroups: [...own.nicGroups, { ...DEFAULT_NIC_GROUP }] }),
  );

export const withoutOwnRow = (c: Config, nodes: readonly number[], index: number): Config =>
  onEach(c, nodes, (own, x, node) => {
    if (own.nicGroups.length <= 1) return x;
    const to = (ref: string): string | null => {
      const [group, position] = ref.split('.').map(Number) as [number, number];
      return group === index ? null : `${group > index ? group - 1 : group}.${position}`;
    };
    const { portLayout, cables, ...rest } = own;
    const layout = portLayout
      ?.map((l) => ({ ...l, ports: l.ports.flatMap((r) => to(r) ?? []) }))
      .filter((l) => l.ports.length > 0);
    const left = cablesWithoutRow(cables, index);
    return withOwn(mapRefs(x, node, to), node, {
      ...rest,
      nicGroups: own.nicGroups.filter((_, i) => i !== index),
      ...(layout && { portLayout: layout }),
      ...(left && { cables: left }),
    });
  });
