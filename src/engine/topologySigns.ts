// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { isOpenWarning } from './designCheck.ts';
import { serverStates, type Known } from './serverState.ts';
import { switchFaces } from './switchFaces.ts';
import { MESSAGES } from '../i18n/messages.ts';
import type { Locale } from '../i18n/types.ts';
import type { WizardStep } from '../lib/routes.ts';
import { isLocal, storageNodes, planStorages } from '../model/extraStorage.ts';
import { isWithoutCable } from '../model/noCable.ts';
import { nameableDevices } from '../model/naming.ts';
import { switchIndex, switchKey } from '../model/switches.ts';
import type { ProjectConfig } from '../model/schema.ts';
import { currentReads, type ServerFacts } from '../model/serverFacts.ts';
import { serversRun } from './guestLoad.ts';
import { planNetwork, planForNode, type Link, type NetworkPlan } from './networkGenerator.ts';
import { allNodes } from './networkRenderer.ts';
import type { Finding } from './rulesEngine.ts';
import { trafficOf, type Topology, type Traffic } from './topology.ts';
import { portKey } from './topologyReach.ts';

/**
 * What the drawing says about its parts besides the traffic (PLAN.md, topology round 2): the
 * setting each one opens, the findings of the health check that are about it, and what was down
 * when the servers were last read. Findings and state are signs with a symbol, never a colour of
 * a line: that one is for traffic only, and red dashes for a simulated failure only. Pure.
 */

export interface Target {
  step: WizardStep;
  field: string;
}

/** The setting behind a box, server or lane; null = it has none. */
export function targetOf(id: string, config: ProjectConfig): Target | null {
  const to = (step: WizardStep, field: string): Target => ({ step, field });
  if (id.startsWith('switch')) return to('network', 'network.switch.redundantSwitches');
  if (id.startsWith('lane-')) return to('network', 'network.portLayout');
  if (id.startsWith('node')) return to('cluster', 'cluster.compute.socketsPerNode');
  if (id.startsWith('group')) return to('cluster', 'cluster.nodeCount');
  if (id.startsWith('extra-')) return to('storage', 'storage.extra');
  switch (id) {
    case 'ceph':
      return config.storage.primary === 'ceph'
        ? to('storage', 'storage.ceph.osdsPerNode')
        : to('storage', 'storage.extra');
    case 'shared-storage':
    case 'san-a':
    case 'san-b':
      return to('storage', 'storage.primary');
    case 'san-witness':
      return to('storage', 'storage.sanMirror.witness');
    case 'router':
      return to('network', 'network.router');
    case 'oob':
      return to('network', 'network.oob.placement');
    case 'qdevice':
      return to('cluster', 'cluster.qdevice');
    case 'pdm':
      return to('operations', 'manager.place');
    case 'pbs':
      return to('backup', 'backup.pbsPlacement');
    case 'veeam':
    case 'no-backup':
    case 'other-backup':
      return to('backup', 'backup.solution');
    case 'offsite':
      return to('backup', 'backup.offsiteCopy');
    default:
      return null;
  }
}

/** Where the names of all servers, or of all other devices, are set. */
export const namesTarget = (key: string): Target => ({
  step: 'servers',
  field: key.startsWith('server-') ? 'network.naming.pattern' : 'network.naming.devices',
});

/** The server or device a box stands for, as its name is kept (model/naming.ts); null = none. */
export function nameKeyOf(id: string, config: ProjectConfig): string | null {
  const known = new Set(nameableDevices(config).map((d) => d.key));
  const of = (key: string) => (known.has(key) ? key : null);
  const node = /^node-?(\d+)$/.exec(id)?.[1];
  if (node) return `server-${node}`;
  const sw = /^switch(\d)$/.exec(id)?.[1];
  if (sw) return of(switchKey(Number(sw)));
  const storages = planStorages(config);
  const extra = /^extra-(\d+)$/.exec(id)?.[1];
  const p = extra ? storages.find((x) => x.index === Number(extra)) : storages.find((x) => x.main);
  if (extra || id === 'shared-storage') return p ? (of(`nas-${p.id}`) ?? of(`san-${p.id}`)) : null;
  if (id === 'san-a' || id === 'san-b') return p ? of(`san-${p.id}${id.slice(-1).toUpperCase()}`) : null; // prettier-ignore
  return of(id === 'san-witness' ? 'witness' : id);
}

// ------------------------------------------------------------------- signs

export type SignKind = 'critical' | 'down' | 'warning' | 'noCable';
const ORDER: readonly SignKind[] = ['critical', 'down', 'warning', 'noCable'];

/** Where a sign belongs, before anything is laid out. */
type Place =
  | { on: 'box'; id: string }
  /** The lane that carries this traffic. */
  | { on: 'traffic'; traffic: Traffic }
  | { on: 'server'; node: number }
  | { on: 'port'; node: number; link: string };

export interface PlacedSign {
  kind: SignKind;
  text: string;
  place: Place;
  /** Opens the setting that solves it; without one, the part's own. */
  target?: Target;
}

/** Findings about a link, by the traffic that suffers. */
const TRAFFIC_RULES: Record<string, Traffic> = {
  'ceph.network-speed': 'ceph',
  'ceph.dedicated-network': 'ceph',
  'storage.nvme-speed': 'ceph',
  'network.dedicated-storage-ports': 'storage',
  'network.jumbo-frames': 'storage',
  'storage.roce-rdma': 'storage',
  'storage.roce-shared-link': 'storage',
  'storage.shared-storage-link': 'storage',
  'corosync.no-dedicated-link': 'corosync',
  'corosync.single-link': 'corosync',
  'live.corosync-link': 'corosync',
  'spof.single-nic': 'vm',
  'spof.single-uplink': 'vm',
  'network.slow-links': 'vm',
};
/** The boxes of the main storage. */
const STORAGE_BOXES = ['ceph', 'shared-storage', 'san-a'];

/** The places of a finding; none when no part of the drawing stands for it. */
function placesOf(f: Finding, config: ProjectConfig, topo: Topology): Place[] {
  const box = (id: string): Place[] =>
    topo.boxes.some((b) => b.id === id && b.h > 0) ? [{ on: 'box', id }] : [];
  // It names servers: those.
  const hosts = new Map(allNodes(config).map((n) => [n.hostname, n.index]));
  const named = [...new Set(f.items.flatMap((i) => (i.guest ? [] : (hosts.get(i.name) ?? []))))];
  if (named.length > 0) return named.map((node) => ({ on: 'server', node }));
  const rule = TRAFFIC_RULES[f.ruleId];
  if (rule) {
    // A finding about fast disks is about the storage network when there is no Ceph.
    const traffic = [rule, 'storage' as const].find((x) =>
      topo.lanes.some((l) => trafficOf(l).includes(x)),
    );
    return traffic && (traffic === rule || rule === 'ceph') ? [{ on: 'traffic', traffic }] : [];
  }
  const field = f.field ?? '';
  // Cables without a port: at the switches they go to, whichever that is.
  if (f.ruleId === 'network.switch-ports') {
    const at = switchFaces(config, planNetwork(config)).filter((x) => x.homeless.length > 0);
    const there = at.flatMap((x) => box(`switch${switchIndex(x.id)}`));
    if (there.length > 0) return there;
  }
  if (field.startsWith('network.switch.')) return box('switch0');
  if (field.startsWith('cluster.qdevice') || field === 'rooms.qdevice') return box('qdevice');
  if (field === 'network.router' || field === 'network.have.router') return box('router');
  if (field === 'storage.sanMirror.witness') return box('san-witness');
  if (field === 'storage.extra')
    return topo.boxes
      .filter((b) => b.id.startsWith('extra-'))
      .slice(0, 1)
      .flatMap((b) => box(b.id));
  if (f.ruleId === 'live.ceph-health' || f.ruleId.startsWith('ceph.')) return box('ceph');
  if (f.category === 'storage' && f.step === 'storage' && !/bootDisk|bootSsd/.test(field))
    return STORAGE_BOXES.flatMap(box).slice(0, 1);
  if (field === 'backup.offsiteCopy' || field === 'rooms.offsite')
    return [...box('offsite'), ...box('pbs'), ...box('veeam'), ...box('other-backup')].slice(0, 1);
  if (/^backup\.(solution|pbs|dualUplink|encrypt|retention)/.test(field))
    return [...box('no-backup'), ...box('pbs'), ...box('veeam'), ...box('other-backup')].slice(
      0,
      1,
    );
  return [];
}

export interface FindingSigns {
  signs: PlacedSign[];
  /** Open warnings and critical findings, and how many of them the drawing shows. */
  shown: number;
  total: number;
}

export function findingSigns(
  findings: readonly Finding[],
  config: ProjectConfig,
  topo: Topology,
): FindingSigns {
  const open = findings.filter((f) => isOpenWarning(f));
  const placed = open.map((f) => ({ f, places: placesOf(f, config, topo) }));
  return {
    signs: placed.flatMap(({ f, places }) =>
      places.map((place) => ({
        kind: f.severity === 'critical' ? ('critical' as const) : ('warning' as const),
        text: f.title,
        place,
        ...(f.field ? { target: { step: f.step, field: f.field } } : {}),
      })),
    ),
    shown: placed.filter((p) => p.places.length > 0).length,
    total: open.length,
  };
}

// ------------------------------------------------------------------- live state

export interface LiveState {
  signs: PlacedSign[];
  /** Time of the oldest read used. */
  readAt: string;
  servers: number;
  links: number;
  storages: number;
  /** Servers no read tells about. */
  unread: string[];
}

/**
 * Ports of a link that are up on a server, without those that have no cable on purpose; null = the
 * read does not have this link.
 */
function portsUp(
  link: Link,
  facts: ServerFacts,
  meant: readonly string[],
): { up: number; all: number } | null {
  const iface = facts.live.ifaces.find((i) => i.name === link.name);
  if (!iface) return null;
  const members = facts.live.ifaces.filter(
    (i) => i.master === link.name && i.kind === 'nic' && !meant.includes(i.name),
  );
  if (link.kind !== 'bond' || members.length === 0) return { up: iface.up ? 1 : 0, all: 1 };
  return { up: iface.up ? members.filter((m) => m.up).length : 0, all: members.length };
}

/** What was down when the servers were last read; null = they do not run yet, or never read. */
export function liveState(
  config: ProjectConfig,
  plan: NetworkPlan,
  servers: Record<string, ServerFacts>,
  locale: Locale = 'en',
  /** The project they belong to. */
  known: Known = {},
): LiveState | null {
  const reads = currentReads(servers);
  const facts = Object.values(reads);
  if (facts.length === 0 || !serversRun(config, servers)) return null;
  const t = MESSAGES[locale].engine.topology.live;
  const at = (f: ServerFacts) => Date.parse(f.collectedAt) || 0;
  const signs: PlacedSign[] = [];
  const unread: string[] = [];
  let down = 0;
  const away = new Set<number>();
  const states = new Map(serverStates({ ...known, config, servers }).map((s) => [s.node, s.is]));
  let links = 0;
  const inactive = new Map<string, string[]>();
  for (const n of allNodes(config)) {
    const own = reads[String(n.index)];
    const host = own?.host || n.hostname;
    const is = states.get(n.index)!;
    if (is === 'off' || is === 'dead' || is === 'out') {
      down++;
      away.add(n.index);
      const text = is === 'out' ? MESSAGES[locale].engine.change.checks.outNow(host) : t.server(host); // prettier-ignore
      signs.push({ kind: 'down', text, place: { on: 'server', node: n.index } });
      // Its links and storages went with it, and its own read is from before.
      continue;
    }
    if (!own) {
      if (is !== 'on') unread.push(host);
      continue;
    }
    for (const link of planForNode(config, n.index, plan).links) {
      if (link.purposes.includes('unused')) continue;
      const at = { on: 'port', node: n.index, link: link.name } as const;
      const target = { step: 'network', field: 'network.noCable' } as const;
      const meant = link.members
        .filter((m) => isWithoutCable(config, n.index, m.ref))
        .filter((m) => !own.live.ifaces.some((i) => i.name === m.name && i.up))
        .map((m) => m.name);
      if (meant.length > 0)
        signs.push({ kind: 'noCable', text: `${host}: ${meant.join(', ')}`, place: at, target });
      if (meant.length === link.members.length) continue;
      const ports = portsUp(link, own, meant);
      if (!ports || ports.up === ports.all) continue;
      links++;
      signs.push({
        ...{ kind: 'down', target },
        text:
          ports.up === 0 ? t.link(host, link.name) : t.ports(host, link.name, ports.up, ports.all),
        place: at,
      });
    }
    for (const s of own.live.storageStatus ?? [])
      if (!s.active) inactive.set(s.id, [...(inactive.get(s.id) ?? []), host]);
  }
  let storages = 0;
  for (const p of planStorages(config)) {
    // What is on the disks of a server goes with it.
    const gone = away.size > 0 && isLocal(p) && storageNodes(config, p).every((n) => away.has(n)); // prettier-ignore
    const on = inactive.get(p.id) ?? (gone ? allNodes(config).filter((n) => away.has(n.index)).map((n) => n.hostname) : undefined); // prettier-ignore
    if (!on) continue;
    storages++;
    const id = p.kind === 'ceph' ? 'ceph' : p.main ? 'shared-storage' : `extra-${p.index}`;
    signs.push({ kind: 'down', text: t.storage(p.id, on.join(', ')), place: { on: 'box', id } });
  }
  // The read of a server that is away is from before.
  const alive = Object.entries(reads).flatMap(([n, f]) => (away.has(Number(n)) ? [] : [f]));
  const oldest = (alive.length > 0 ? alive : facts).reduce((a, b) => (at(b) < at(a) ? b : a));
  return { signs, readAt: oldest.collectedAt, servers: down, links, storages, unread };
}

// ------------------------------------------------------------------- on the drawing

export interface Spot {
  key: string;
  x: number;
  y: number;
  /** The worst of its signs. */
  kind: SignKind;
  texts: string[];
  target: Target | null;
  /** The part it is on, as engine/topologyReach.ts calls it. */
  part: string;
}

/** Puts the signs on the drawing: one mark for each part and kind, beside each other. */
export function signSpots(
  topo: Topology,
  signs: readonly PlacedSign[],
  config: ProjectConfig,
): Spot[] {
  const at = new Map<
    string,
    { x: number; y: number; part: string; on: string; signs: PlacedSign[] }
  >();
  const put = (key: string, x: number, y: number, part: string, sign: PlacedSign, on = part) => {
    const known = at.get(key);
    if (known) known.signs.push(sign);
    else at.set(key, { x, y, part, on, signs: [sign] });
  };
  for (const s of signs) {
    const { place } = s;
    if (place.on === 'box') {
      const box = topo.boxes.find((b) => b.id === place.id && b.h > 0);
      // Two mirrored arrays are one storage.
      const b = box ?? (place.id === 'shared-storage' ? topo.boxes.find((x) => x.id === 'san-a') : undefined); // prettier-ignore
      if (b) put(b.id, b.x + b.w - 4, b.y + 2, b.id, s);
      continue;
    }
    if (place.on === 'traffic') {
      const lane = topo.lanes.find((l) => trafficOf(l).includes(place.traffic));
      if (lane) put(lane.id, lane.x1 + 10, lane.y, lane.id, s);
      continue;
    }
    const card = topo.nodes.find((n) => n.servers.includes(place.node));
    if (!card) continue;
    const tile = card.tiles?.find((x) => x.node === place.node);
    const port = place.on === 'port' && !tile && card.ports.find((p) => p.label === place.link);
    if (port)
      put(
        `${card.id}-${place.link}`,
        port.x,
        card.y - 18,
        card.id,
        s,
        portKey(card.id, port.link ?? ''),
      );
    else if (tile)
      put(`tile${place.node}`, tile.x + tile.w - 3, tile.y + 3, card.id, s, `tile:${place.node}`);
    else put(card.id, card.x + card.w - 2, card.y + 4, card.id, s);
  }
  return [...at].flatMap(([key, { x, y, part, on, signs: mine }]) => {
    const kinds = ORDER.filter((k) => mine.some((s) => s.kind === k));
    return kinds.map((kind, i) => {
      const list = mine.filter((s) => s.kind === kind);
      // Along a lane they go to the right, on a corner to the left.
      const dx = part.startsWith('lane-') ? i * 17 : -i * 17;
      return {
        key: `${key}-${kind}`,
        x: x + dx,
        y,
        kind,
        part: on,
        texts: [...new Set(list.map((s) => s.text))],
        target: list.find((s) => s.target)?.target ?? targetOf(part, config),
      };
    });
  });
}
