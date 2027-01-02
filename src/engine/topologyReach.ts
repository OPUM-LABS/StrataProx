// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import type { Messages } from '../i18n/messages.ts';
import type { FrontPart } from './topologyFront.ts';
import type { Tone, TopoBox, TopoEdge, TopoNode, Topology, Traffic } from './topology.ts';

/**
 * What belongs to the part of the drawing somebody points at: a storage lights up its disks and
 * its network, a backup server the whole way of the backups, a server its cables, ports and disks.
 * Everything else steps back. Parts have keys: the ID of a box, server, lane or cable, `tile:3`,
 * `cell:0`, `disk:1:vm-pool`, `plug:switch0:server-1/1.0`, `port:node1:bond0`, `room:room-a` and
 * `mesh`. Pure.
 */

export interface Reach {
  lit: ReadonlySet<string>;
  /** Of a line with several kinds of traffic only these; empty = all of them. */
  as: readonly Traffic[];
  /** The colour of what runs along the cables; missing = that of the line. */
  beads?: Tone;
  /** The cables and lanes something runs along; true = against the way they are drawn. */
  flow: ReadonlyMap<string, boolean>;
}

const isSwitch = (id: string) => /^switch\d$/.test(id);
const isNode = (id: string) => /^(?:node|group)\d+$/.test(id);
const isLane = (id: string) => id.startsWith('lane-');
const ARRAYS = ['san-a', 'san-b'];
const STORAGES = /^(?:ceph|shared-storage|san-[ab]|extra-\d+|repl-label|local-label)$/;
export const portKey = (node: string, link: string): string => `port:${node}:${link}`;

/** Every port of a switch that has a cable, with the switch it is on. */
const plugsOf = (topo: Topology) =>
  topo.boxes.flatMap((sw) =>
    (sw.front?.parts ?? []).flatMap((part) => (part.key ? [{ sw: sw.id, part }] : [])),
  );
/** Every disk that is used, with the server it is in. */
const disksOf = (topo: Topology) =>
  topo.nodes.flatMap((n) => [
    ...(n.front?.parts ?? []).map((part) => ({ node: n, server: n.servers[0]!, part })),
    ...(n.tiles ?? []).flatMap((x) => x.disks.map((part) => ({ node: n, server: x.node, part }))),
  ]);
/** The storage a disk belongs to, or `boot`. */
const groupOf = (key: string) => key.split(':').slice(2).join(':');

class Finder {
  readonly lit = new Set<string>();
  readonly topo: Topology;
  readonly plugs;
  readonly disks;
  constructor(topo: Topology) {
    this.topo = topo;
    this.plugs = plugsOf(topo);
    this.disks = disksOf(topo);
  }
  box = (id: string): TopoBox | undefined => this.topo.boxes.find((b) => b.id === id);
  joined = (id: string): TopoEdge[] => this.topo.edges.filter((e) => e.joins.includes(id));
  plug(p: { sw: string; part: FrontPart }) {
    this.lit.add(p.part.key!).add(p.sw);
  }
  /** The frame of a server, without what is in it. */
  server(node: number): TopoNode | undefined {
    const n = this.topo.nodes.find((x) => x.servers.includes(node));
    if (n) this.lit.add(n.id).add(`tile:${node}`);
    return n;
  }
  servers(n: TopoNode) {
    n.servers.forEach((x) => this.server(x));
  }
  /** Disks by their keys, with their servers. */
  take(keys: readonly string[]) {
    for (const key of keys) {
      this.lit.add(key);
      this.server(Number(key.split(':')[1]));
    }
  }
  /** One network, with everything on it or only these servers and their switches. */
  lane(id: string, only?: readonly number[]) {
    const { lit } = this;
    const link = this.topo.lanes.find((l) => l.id === id)?.link;
    if (link === undefined) return;
    lit.add(id);
    const mine = this.plugs.filter(
      ({ part: { link: on, owner } }) =>
        on === link && owner?.node !== undefined && (!only || only.includes(owner.node)),
    );
    mine.forEach((p) => this.plug(p));
    const at = new Set(mine.map((p) => p.sw));
    for (const e of this.joined(id)) {
      const end = e.joins.find((x) => x !== id)!;
      const n = this.topo.nodes.find((x) => x.id === end);
      if (n) {
        if (only && !n.servers.some((x) => only.includes(x))) continue;
        lit.add(e.id).add(portKey(n.id, link));
        if (only) only.forEach((x) => n.servers.includes(x) && this.server(x));
        else this.servers(n);
        // Where the ports are too many to be drawn, all switches of the network are meant.
      } else if (!only || at.size === 0 || at.has(end)) lit.add(e.id).add(end);
    }
  }
  mesh(tone?: Tone) {
    for (const e of this.topo.edges.filter(
      (x) => x.link === 'mesh' && (!tone || x.tone === tone),
    )) {
      this.lit.add(e.id).add('mesh-label');
      for (const n of this.topo.nodes.filter((x) => e.joins.includes(x.id))) {
        this.servers(n);
        this.lit.add(portKey(n.id, 'mesh'));
      }
    }
  }
  /** The cables between two switches, with their ports. */
  between(sw: string) {
    for (const e of this.joined(sw).filter((x) => x.joins.every(isSwitch))) {
      this.lit.add(e.id);
      e.joins.forEach((x) => this.lit.add(x));
      this.plugs
        .filter((p) => e.joins.includes(p.sw) && /:peer\//.test(p.part.key!))
        .forEach((p) => this.plug(p));
    }
  }
  /** A device of its own with its cables and ports, not yet what is behind the switches. */
  device(id: string) {
    this.lit.add(id);
    for (const e of this.joined(id)) {
      this.lit.add(e.id);
      for (const end of e.joins) {
        const n = this.topo.nodes.find((x) => x.id === end);
        if (n) this.servers(n);
        else this.lit.add(end);
      }
    }
    this.plugs
      .filter((p) => p.part.owner?.device === id && p.sw !== 'oob')
      .forEach((p) => this.plug(p));
    this.box(id)?.cells?.forEach((_, i) => this.lit.add(`cell:${i}`));
  }
}

function whole(f: Finder, id: string): Omit<Reach, 'lit' | 'flow'> {
  const { topo, lit } = f;
  const b = f.box(id);
  if (!b) return { as: [] };
  // Where the backups come from, and where nothing protects them.
  if (id === 'no-backup' || id === 'other-backup') {
    topo.nodes.forEach((n) => f.servers(n));
    f.device(id);
    for (const s of topo.boxes.filter((x) => STORAGES.test(x.id))) {
      lit.add(s.id);
      s.cells?.forEach((_, i) => lit.add(`cell:${i}`));
      f.take(s.disks ?? []);
    }
    return { as: [], beads: b.tone };
  }
  if (id === 'offsite') {
    const from = topo.edges.find((e) => e.id === 'offsite-sync')?.joins[0];
    const way = from ? whole(f, from) : { as: [] };
    f.device(id);
    return way;
  }
  (ARRAYS.includes(id) ? ARRAYS : [id]).forEach((x) => f.device(x));
  f.take(b.disks ?? []);
  b.uses?.lanes.forEach((l) => f.lane(l));
  // Without a cable of its own it runs on the servers.
  if (id === 'pbs' && f.joined(id).every((e) => e.id === 'offsite-sync'))
    topo.nodes.forEach((n) => f.servers(n));
  if (STORAGES.test(id)) f.mesh(b.tone);
  for (const e of topo.edges)
    if (e.joins.every((x) => isSwitch(x) && lit.has(x)) && b.uses) lit.add(e.id);
  return {
    as: b.uses?.as ?? [],
    // The label of a storage on the servers' own disks has no colour of its own.
    ...(b.tone !== 'muted' ? { beads: b.tone } : b.disks ? { beads: 'storage' as const } : {}),
  };
}

function aServer(f: Finder, only: readonly number[]) {
  const { topo, lit } = f;
  for (const n of topo.nodes.filter((x) => x.servers.some((s) => only.includes(s)))) {
    n.servers.filter((s) => only.includes(s)).forEach((s) => f.server(s));
    for (const e of f.joined(n.id)) {
      const lane = e.joins.find(isLane);
      if (lane) f.lane(lane, only);
      else {
        lit.add(e.id);
        e.joins.filter((x) => !isNode(x)).forEach((x) => lit.add(x));
        if (e.link) lit.add(portKey(n.id, e.link));
      }
    }
    lit.add(`cell:${topo.nodes.indexOf(n)}`);
  }
  const own = f.disks.flatMap((d) => (only.includes(d.server) ? (d.part.key ?? []) : []));
  own.forEach((k) => lit.add(k));
  for (const b of topo.boxes) if (b.disks?.some((k) => own.includes(k))) lit.add(b.id);
  f.plugs
    .filter(({ part: { owner } }) => only.includes(owner?.node ?? owner?.behind ?? 0))
    .forEach((p) => f.plug(p));
}

function aSwitch(f: Finder, id: string) {
  const { topo, lit } = f;
  lit.add(id);
  f.plugs.filter((p) => p.sw === id).forEach((p) => f.plug(p));
  for (const e of f.joined(id)) {
    lit.add(e.id);
    const lane = e.joins.find(isLane);
    if (!lane) {
      e.joins.filter((x) => !isSwitch(x)).forEach((x) => lit.add(x));
      continue;
    }
    lit.add(lane);
    const link = topo.lanes.find((l) => l.id === lane)!.link!;
    for (const riser of f.joined(lane)) {
      const n = topo.nodes.find((x) => riser.joins.includes(x.id));
      if (!n) continue;
      lit.add(riser.id).add(portKey(n.id, link));
      f.servers(n);
    }
  }
  if (id !== 'oob') return;
  for (const { part } of f.plugs.filter((p) => p.sw === id)) {
    if (part.owner?.behind) f.server(part.owner.behind);
    else if (part.owner?.device) lit.add(part.owner.device);
  }
}

/** What stands in a room, with the cables that do not leave it. */
function aRoom(f: Finder, id: string): boolean {
  const { topo, lit } = f;
  const r = topo.rooms.find((x) => x.id === id);
  if (!r || topo.rooms.length < 2) return false;
  const inside = (b: { x: number; y: number; w: number; h: number }) =>
    b.x + b.w / 2 > r.x && b.x + b.w / 2 < r.x + r.w && b.y + b.h / 2 > r.y && b.y + b.h / 2 < r.y + r.h; // prettier-ignore
  for (const n of topo.nodes.filter(inside)) {
    f.servers(n);
    f.disks.filter((d) => d.node === n).forEach((d) => d.part.key && lit.add(d.part.key));
    lit.add(`cell:${topo.nodes.indexOf(n)}`);
    [...n.ports, ...n.rows].forEach((p) => p.link && lit.add(portKey(n.id, p.link)));
  }
  for (const b of topo.boxes.filter(inside)) {
    lit.add(b.id);
    f.plugs.filter((p) => p.sw === b.id).forEach((p) => f.plug(p));
  }
  for (const e of topo.edges)
    if (e.joins.some((x) => lit.has(x)) && e.joins.every((x) => lit.has(x) || isLane(x))) {
      lit.add(e.id);
      e.joins.forEach((x) => lit.add(x));
    }
  return true;
}

/** What a cable is part of. */
function keyOfEdge(topo: Topology, e: TopoEdge): string {
  const lane = e.joins.find(isLane);
  const node = e.joins.find(isNode);
  if (lane && node) return portKey(node, e.link ?? '');
  if (lane) return lane;
  if (e.link === 'mesh') return 'mesh';
  if (e.id.endsWith('-osd')) return `cell:${topo.nodes.findIndex((n) => n.id === node)}`;
  return e.joins.find((x) => !isSwitch(x) && !isNode(x)) ?? e.id;
}

/** What lights up for a part; null = nothing in particular. */
export function reachOf(topo: Topology, key: string): Reach | null {
  const f = new Finder(topo);
  const { lit } = f;
  const [kind = '', a = '', ...rest] = key.split(':');
  let more: Omit<Reach, 'lit' | 'flow'> = { as: [] };
  const edge = topo.edges.find((e) => e.id === key);
  const node = topo.nodes.find((n) => n.id === key);
  if (edge) {
    const of = keyOfEdge(topo, edge);
    if (of !== key) return reachOf(topo, of);
    f.between(edge.joins[0]!);
  } else if (kind === 'port') {
    const n = topo.nodes.find((x) => x.id === a);
    const link = rest.join(':');
    if (link === 'mesh') return reachOf(topo, 'mesh');
    const lane = topo.lanes.find((l) => l.link === link);
    if (!n || !lane) return null;
    f.lane(lane.id, n.servers);
  } else if (kind === 'plug') {
    const p = f.plugs.find((x) => x.part.key === key);
    if (!p) return null;
    const { owner, link } = p.part;
    const lane = topo.lanes.find((l) => l.link === link);
    f.plug(p);
    if (owner?.node !== undefined && lane) f.lane(lane.id, [owner.node]);
    else if (owner?.node ?? owner?.behind) f.server((owner?.node ?? owner?.behind)!);
    else if (/:peer\//.test(key)) f.between(p.sw);
    else if (owner?.device && f.box(owner.device)) {
      lit.add(owner.device);
      for (const e of f.joined(owner.device)) if (e.joins.includes(p.sw)) lit.add(e.id);
    }
  } else if (kind === 'disk') {
    const box = topo.boxes.find((b) => b.disks?.includes(key));
    if (groupOf(key) !== 'boot' && box) return reachOf(topo, box.id);
    if (box) lit.add(box.id);
    f.take([key]);
  } else if (kind === 'cell') {
    const n = topo.nodes[Number(a)];
    if (!n) return null;
    f.servers(n);
    lit.add(key).add('ceph');
    // With a mesh there is no line between them.
    f.joined(n.id).forEach((e) => e.joins.includes('ceph') && lit.add(e.id));
    const all = f.box('ceph')?.disks ?? [];
    f.take(all.filter((d) => n.servers.includes(Number(d.split(':')[1]))));
    more = { as: ['ceph'], beads: 'ceph' };
  } else if (kind === 'tile') aServer(f, [Number(a)]);
  else if (kind === 'room') {
    if (!aRoom(f, a)) return null;
  } else if (node) aServer(f, node.servers);
  else if (isLane(key)) {
    if (!topo.lanes.some((l) => l.id === key)) return null;
    f.lane(key);
    for (const b of topo.boxes) if (b.uses?.lanes.includes(key)) f.device(b.id);
  } else if (key === 'mesh' || key === 'mesh-label') {
    f.mesh();
    if (lit.size === 0) return null;
  } else if (isSwitch(key) || key === 'oob') aSwitch(f, key);
  else if (/^site-\d$/.test(key)) return null;
  else if (f.box(key)) more = whole(f, key);
  else return null;
  return { lit, ...more, flow: flowOf(topo, lit, more.beads) };
}

/** Beads run along every lit cable that is in use; those of backups towards where they are kept. */
function flowOf(topo: Topology, lit: ReadonlySet<string>, beads?: Tone): Map<string, boolean> {
  const flow = new Map<string, boolean>();
  for (const e of topo.edges) {
    const { joins } = e;
    // Between two switches, on a spare cable and to what is missing nothing is known to run.
    if (!lit.has(e.id) || e.failed || e.tone === 'muted') continue;
    if (e.dashed && joins.some(isLane)) continue;
    // Drawn from the device to the switch, and from there down to the network.
    flow.set(e.id, beads === 'backup' && joins.some(isSwitch));
  }
  for (const l of topo.lanes) if (lit.has(l.id) && !l.failed && !l.dashed) flow.set(l.id, false);
  return flow;
}

// ------------------------------------------------------------------- in words

export interface Says {
  title: string;
  lines: string[];
}

/** What stands beside the pointer: the name in full, and what the drawing has no room for. */
export function saysOf(topo: Topology, key: string, t: Messages): Says | null {
  const w = t.engine.topology.front;
  const box = (id: string) => topo.boxes.find((b) => b.id === id);
  const names = (list: readonly (string | undefined)[]) =>
    [...new Set(list)].filter(Boolean).join(', ');
  const serverName = (n: number) => {
    const card = topo.nodes.find((x) => x.servers.includes(n));
    return card?.tiles?.find((x) => x.node === n)?.title ?? card?.title ?? '';
  };
  const lanesIn = (ids: readonly string[]) =>
    names(topo.lanes.filter((l) => ids.includes(l.id)).map((l) => l.label));
  const plugs = plugsOf(topo);
  const edge = topo.edges.find((e) => e.id === key);
  if (edge) {
    const of = keyOfEdge(topo, edge);
    if (of !== key) return saysOf(topo, of, t);
    return { title: edge.joins.map((x) => box(x)?.title ?? '').join(' – '), lines: [w.reach.peer] };
  }
  const [kind = '', a = '', ...rest] = key.split(':');
  const server = (n: number, title: string, sub: string): Says => {
    const disks = disksOf(topo).filter((d) => d.server === n && d.part.key);
    const count = disks.filter((d) => groupOf(d.part.key!) === 'boot').length;
    const cables = topo.boxes.flatMap((sw) => {
      const here = plugs.filter((p) => p.sw === sw.id && p.part.owner?.node === n).length;
      return here > 0 ? [w.reach.cables(here, sw.title)] : [];
    });
    return {
      title,
      lines: [
        sub,
        names([
          ...(count > 0 ? [w.reach.boot(count)] : []),
          ...disks.filter((d) => groupOf(d.part.key!) !== 'boot').map((d) => d.part.about),
        ]),
        cables.join(', '),
      ].filter(Boolean),
    };
  };
  if (kind === 'port') {
    const n = topo.nodes.find((x) => x.id === a);
    const lane = topo.lanes.find((l) => l.link === rest.join(':'));
    if (rest[0] === 'mesh') return saysOf(topo, 'mesh', t);
    const port = n?.ports.find((p) => p.link === rest.join(':'));
    if (!n || !lane || !port) return null;
    const at = plugs.filter((p) => p.part.link === port.link && n.servers.includes(p.part.owner?.node ?? 0)); // prettier-ignore
    return {
      title: `${n.title} · ${port.label}`,
      lines: [
        [lane.detail, lane.detail2].filter(Boolean).join(' '),
        at.length > 0 ? w.reach.at(names(at.map((p) => box(p.sw)!.title))) : '',
      ].filter(Boolean),
    };
  }
  if (kind === 'plug') {
    const p = plugs.find((x) => x.part.key === key);
    return p ? { title: p.part.about, lines: [w.reach.at(box(p.sw)!.title)] } : null;
  }
  if (kind === 'disk') {
    const d = disksOf(topo).find((x) => x.part.key === key);
    return d ? { title: d.part.about, lines: [serverName(d.server)] } : null;
  }
  if (kind === 'cell') {
    const c = box('ceph')?.cells?.[Number(a)];
    return c ? { title: c.text, lines: [] } : null;
  }
  if (kind === 'tile') {
    const x = topo.nodes.flatMap((n) => n.tiles ?? []).find((y) => y.node === Number(a));
    return x ? server(x.node, x.title, x.sub) : null;
  }
  if (kind === 'room') {
    const r = topo.rooms.find((x) => x.id === a);
    return r && topo.rooms.length > 1 ? { title: r.label, lines: [] } : null;
  }
  const n = topo.nodes.find((x) => x.id === key);
  if (n)
    return n.tiles ? { title: n.title, lines: [] } : server(n.servers[0]!, n.title, n.sub ?? '');
  const lane = topo.lanes.find((l) => l.id === key);
  if (lane) {
    const by = topo.boxes.filter((b) => b.uses?.lanes.includes(key) && b.h > 0);
    return {
      title: lane.label,
      lines: [
        [lane.detail, lane.detail2].filter(Boolean).join(' '),
        by.length > 0 ? w.reach.usedBy(names(by.map((b) => b.title))) : '',
      ].filter(Boolean),
    };
  }
  if (key === 'mesh') {
    const b = box('mesh-label');
    return b ? { title: b.title, lines: [] } : null;
  }
  const b = box(key);
  if (!b) return null;
  const hosts = [...new Set((b.disks ?? []).map((k) => Number(k.split(':')[1])))];
  const count = disksOf(topo).filter((d) => d.part.key && b.disks?.includes(d.part.key)).length;
  const ports = b.front?.parts ?? [];
  const ends = topo.edges.filter((e) => e.joins.includes(key)).flatMap((e) => e.joins);
  const at = topo.boxes
    .filter((x) => isSwitch(x.id) && x.id !== key && ends.includes(x.id))
    .map((x) => x.title);
  return {
    title: b.title,
    lines: [
      b.sub ?? '',
      b.fill && !b.sub?.includes(`${b.fill.percent} %`) ? b.fill.text : '',
      count > 0 ? w.reach.disks(count, hosts.map(serverName).join(', ')) : '',
      b.uses ? w.reach.over(lanesIn(b.uses.lanes)) : '',
      !b.front && at.length > 0 ? w.reach.at(names(at)) : '',
      ports.length > 0 ? w.reach.ports(ports.filter((p) => !p.free).length, ports.filter((p) => p.free).length) : '', // prettier-ignore
      b.light ? w.lights[b.light.state] : '',
    ].filter(Boolean),
  };
}
