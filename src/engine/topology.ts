// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { guestVlans } from './guestVlans.ts';
import { linkedPairs } from './peerFailure.ts';
import { simulateReal } from './onServers.ts';
import { isWithoutCable } from '../model/noCable.ts';
import { portLost } from './lostParts.ts';
import { productAway, storageTargets } from '../model/backupTargets.ts';
import { openQuestions, type QuestionId } from './confirm.ts';
import { deviceName, shortName } from '../model/naming.ts';
import {
  NIC_SPEED_GBPS,
  extraRoom,
  nodeCompute,
  isMetro,
  managerRoom,
  qdeviceRoom,
  roomSite,
  siteRoom,
  storageRoom,
  switchRoom,
  type Room,
  METRO_NAMES,
  sanLabel,
  serversAt,
  siteOf,
  roomInUse,
  siteName,
} from '../model/derive.ts';
import { NIC_SPEED_LABEL } from '../model/derive.ts';
import { cephCapacity, cephMonitors, formatTb, osdLayout } from './cephCapacity.ts';
import { MESSAGES } from '../i18n/messages.ts';
import type { Locale } from '../i18n/types.ts';
import type { ProjectConfig, TrafficRole } from '../model/schema.ts';
import type { WizardStep } from '../lib/routes.ts';
import { nodesWithOwnNicNames } from '../model/nicNames.ts';
import { isRouterDevice, isRouterPair, routerOf } from '../model/router.ts';
import { routedNetworks } from './router.ts';
import {
  planForNode,
  planNetwork,
  type Link,
  type LinkPurpose,
  type NetworkPlan,
} from './networkGenerator.ts';
import { allNodes, roleIp } from './networkRenderer.ts';
import {
  failureOptions,
  scenarioFits,
  type FailureOption,
  type FailureScenario,
  type FailureSim,
} from './failures.ts';
import {
  managerSwitch,
  qdeviceSwitch,
  backupSwitch,
  dualHomed,
  routerSwitches,
  storageSwitches,
  backupSwitches,
  qdeviceSwitches,
  qdeviceDualHomed,
  switchCabling,
  switchedStorages,
  switchesOf,
  routerLinks,
  uplinksOf,
} from './switchFailure.ts';
import { actsAsOneWith, allSwitches, bondSwitches, canLacp, canVlan, letterOf, networkSwitches, onlyForMaintenance, switchId, switchIndex, switchKey, THIRD_SWITCH } from '../model/switches.ts'; // prettier-ignore
import { peerPairs, plainLinks, routerRooms } from './cables.ts';
import { rackPlan } from './rackPlan.ts';
import { upsRooms } from '../model/ups.ts';
import { oobPlan } from './oobPlan.ts';
import { storageHosts } from './perServer.ts';
import { zfsReplication, disksOn, storageDetails, hasCeph, isLocal, onEthernet, planStorages, storageNodes, type PlanStorage } from '../model/extraStorage.ts'; // prettier-ignore
import { fullAt } from './storageFill.ts';
import { describeDisks, spaceOf, TARGET_FILL } from './storageCapacity.ts';
import { slowPorts, cableName, switchFaces } from './switchFaces.ts';
import {
  DISKS,
  glyphOf,
  placeParts,
  PORTS,
  type PoolLook,
  TILE_DISKS,
  type Fill,
  type Front,
  type FrontPart,
  type Glyph,
  type Light,
  type LightState,
  type Looks,
  type PartOf,
} from './topologyFront.ts';

/**
 * Layout model for the live topology diagram. Pure: positions are computed here (and
 * unit-tested); the React component only draws them. Every element carries the wizard
 * steps it belongs to, so the diagram can highlight what the current step changes.
 */

export type Tone =
  | 'vm'
  | 'storage'
  | 'ceph'
  | 'management'
  | 'corosync'
  | 'backup'
  | 'server'
  | 'witness'
  | 'muted'
  | 'danger';

export interface Pt {
  x: number;
  y: number;
}

/** Kinds of traffic the diagram can be filtered by (the legend's entries). */
export type Traffic = 'vm' | 'management' | 'corosync' | 'storage' | 'ceph' | 'backup' | 'server' | 'witness'; // prettier-ignore
export const TRAFFIC: readonly Traffic[] = [
  'vm',
  'management',
  'corosync',
  'storage',
  'ceph',
  'backup',
  'server',
  'witness',
];
const isTraffic = (tone: Tone): tone is Traffic => (TRAFFIC as readonly string[]).includes(tone);

/** What a part carries, for the traffic filter and hover highlighting. */
export interface Carries {
  /** Traffic it carries; defaults to its tone (a bond can carry several). */
  traffic?: Traffic[];
  /** The uplink (or `mesh`) it belongs to, so hovering one highlights all of its lines. */
  link?: string;
}

/** The traffic a part carries: its own list, else its tone when that is a kind of traffic. */
export function trafficOf(part: Carries & { tone: Tone }): Traffic[] {
  return part.traffic ?? (isTraffic(part.tone) ? [part.tone] : []);
}

export interface Strand {
  tone: Tone;
  /** From the middle of the line, across it. */
  offset: number;
  width: number;
}

/**
 * A line as it is drawn: one strand beside the other for every kind of traffic on it, as in the
 * port strip, so a shared link never looks like it carries only one. A failed one is red.
 */
export function strandsOf(
  part: Carries & { tone: Tone; failed?: boolean },
  width: number,
): Strand[] {
  if (part.failed) return [{ tone: 'danger', offset: 0, width }];
  const all = trafficOf(part);
  if (all.length < 2) return [{ tone: part.tone, offset: 0, width }];
  return all.map((tone, i) => ({ tone, offset: (i - (all.length - 1) / 2) * 2, width: 2 }));
}

interface Tagged extends Carries {
  steps: WizardStep[];
  /** Cut off by the simulated switch failure: drawn red and dashed. */
  failed?: boolean;
}

export interface TopoBox extends Tagged {
  id: string;
  /** Parts aligned under the servers (the Ceph box's OSDs per server). */
  cells?: TopoCell[];
  x: number;
  y: number;
  w: number;
  h: number;
  title: string;
  sub?: string;
  tone: Tone;
  /** Drawn dashed: planned but missing, or not a physical box (e.g. a VM). */
  dashed?: boolean;
  /** Its ports or disks, along the bottom. */
  front?: Front;
  glyph?: Glyph;
  fill?: Fill;
  light?: Light;
  /** The disks it is made of, by their keys (`disk:1:vm-pool`). */
  disks?: string[];
  /** The networks it uses, and which of their traffic is its own. */
  uses?: { lanes: string[]; as: Traffic[] };
}

export interface TopoRow extends Carries {
  failed?: boolean;
  label: string;
  detail: string;
  tone: Tone;
}

/** One server in the card of several. */
export interface TopoTile {
  node: number;
  x: number;
  y: number;
  w: number;
  h: number;
  title: string;
  sub: string;
  failed?: boolean;
  disks: FrontPart[];
  light?: Light;
}

/** The card of one server, or of a whole group when not every server fits beside the others. */
export interface TopoNode extends TopoBox {
  /** Numbers of the servers it stands for. */
  servers: number[];
  /** Every server of a group. */
  tiles?: TopoTile[];
  /** Its hardware and guests, a line each, as far as they are known. */
  facts: string[];
  /** Ports the lanes do not explain; all of them when it has its own, or lanes have no text. */
  rows: TopoRow[];
  /** Uplink ports on the top edge, one per lane. */
  ports: TopoPort[];
  /** Narrow card: the address goes under the name instead of beside it. */
  stacked?: boolean;
}

export interface TopoEdge extends Tagged {
  id: string;
  /** SVG path data. */
  d: string;
  tone: Tone;
  dashed?: boolean;
  width?: number;
  label?: { at: Pt; text: string };
  /** What it connects: IDs of boxes, servers and lanes. */
  joins: string[];
}

/**
 * One uplink (a bond or a port) as a horizontal lane between the switches and the servers:
 * the switches drop onto it, every server rises to it from its port. Only straight lines.
 */
export interface TopoLane extends Tagged {
  id: string;
  y: number;
  /** Where the line starts (right of its label) and ends. */
  x1: number;
  /** Where the label must end, when a cable channel runs between it and the line. */
  labelEnd?: number;
  x2: number;
  /** e.g. `bond1 2×25G`; `detail` lists what it carries (wide layout only). */
  label: string;
  detail?: string;
  /** The rest of a long `detail`. */
  detail2?: string;
  tone: Tone;
  dashed?: boolean;
}

/** Where a line of text stands in a server card, facts first, then rows. */
export const cardLineY = (n: TopoNode, i: number): number =>
  n.y + 44 + (n.stacked ? 12 : 0) + i * ROW_H;

/** A connection point: a dot where a drop or riser meets a lane. */
export interface TopoJunction extends Tagged {
  /** The drop or riser it belongs to. */
  edge: string;
  x: number;
  y: number;
  tone: Tone;
}

/** A port on the top edge of a server card, where its riser starts. */
export interface TopoPort extends Carries {
  failed?: boolean;
  x: number;
  label: string;
  tone: Tone;
}

/** A part of a box aligned under one server (e.g. its OSDs in the Ceph box). */
export interface TopoCell {
  /** Cut off by the simulated failure. */
  failed?: boolean;
  x: number;
  w: number;
  text: string;
}

/**
 * A room (v1.14) as a framed area behind what stands in it: a place with its own power and
 * fire protection. Wide layout only; the offsite places are dashed.
 */
export interface TopoRoom {
  id: string;
  x: number;
  y: number;
  w: number;
  h: number;
  label: string;
  dashed?: boolean;
  /** Taken down by the simulated room failure. */
  failed?: boolean;
}

export interface Topology {
  width: number;
  height: number;
  /** Rooms drawn as areas behind everything else (wide layout). */
  rooms: TopoRoom[];
  /** Wide layout: lane labels say what they carry, side boxes sit next to the switches. */
  wide: boolean;
  boxes: TopoBox[];
  nodes: TopoNode[];
  edges: TopoEdge[];
  lanes: TopoLane[];
  junctions: TopoJunction[];
  /** The failures to offer, for the "simulate a failure" buttons. */
  failureOptions: FailureOption[];
  /** The simulated failure, when one was asked for. */
  failure?: FailureSim;
  caption: string;
  legend: { tone: Traffic; label: string }[];
}

const PAD = 16;
const SWITCH_H = 62;
/** A single device beside the switches. */
const BESIDE_H = 48;
/** The strip with the ports of a switch, or the disks of a server. */
const PORTS_H = 22;
const DISKS_H = 20;
/** A pool under its server. */
const POOL_H = 36;
const POOL_GAP = 6;
/** The box of Ceph, and what the bar in it needs. */
const CEPH_H = 70;
const CEPH_BAR = 12;
const SIDE_H = 40;
/** A room frame's label row and its padding around what stands in it. */
const ROOM_LABEL_H = 18;
const ROOM_PAD = 8;
const LANE_GAP = 26;
/** With a label of three lines. */
const LANE_GAP_LONG = 37;
/** Characters of a lane's detail that fit in one line. */
const DETAIL_CHARS = 26;
const ROW_H = 17;
/** Beside each other; more servers share a card, with a tile for each. */
const MAX_CARDS = 6;
const TILE = { wide: 104, narrow: 78, h: 38, gap: 6 };
/** Narrowest server card (wide / narrow layout); below this fewer servers are drawn. */
const MIN_NODE_W = { wide: 112, narrow: 84 };
/** Narrowest switch box that still shows its name. */
const MIN_SWITCH_W = 104;
/** From this width lane labels say what each lane carries and side boxes flank the switches. */
const WIDE = 680;

const PURPOSE_TONE: Record<LinkPurpose, Tone> = {
  frontend: 'vm',
  storage: 'storage',
  cephCluster: 'ceph',
  management: 'management',
  corosync: 'corosync',
  bridge: 'vm',
  server: 'server',
  unused: 'muted',
};

const PURPOSE_STEPS: Record<LinkPurpose, WizardStep[]> = {
  frontend: ['network'],
  storage: ['network', 'storage'],
  cephCluster: ['network', 'storage'],
  management: ['network'],
  corosync: ['network', 'cluster'],
  bridge: ['network'],
  server: ['network'],
  unused: ['network'],
};

type TopologyTexts = (typeof MESSAGES)['en']['engine']['topology'];

const linkTone = (l: Link): Tone => PURPOSE_TONE[l.purposes[0] ?? 'unused'];

/** e.g. `10G`, `2×25G`. */
function linkSpeed(l: Link): string {
  const speed = NIC_SPEED_LABEL[l.members[0]!.speed].replace(' GbE', 'G');
  return l.kind === 'bond' ? `${l.members.length}×${speed}` : speed;
}
const linkLabel = (l: Link): string => `${l.name} ${linkSpeed(l)}`;

/** One network between the switches and the servers: a lane of the drawing. */
interface LaneLink {
  /** Unique; the name of the link for those every server is planned with. */
  key: string;
  link: Link;
  plan: NetworkPlan;
}

/**
 * The lanes, and for each server with ports or names of its own the lane every link of it is on:
 * the one of the traffic they have in common, else the one with the same bridge. What only such a
 * server has gets a lane of its own, so that a cable never ends on a network it is not in.
 */
function lanesOf(config: ProjectConfig, plan: NetworkPlan) {
  const all = (p: NetworkPlan) => [...uplinksOf(p), ...routerLinks(p)];
  const lanes: LaneLink[] = all(plan).map((link) => ({ key: link.name, link, plan }));
  const common = lanes.length;
  const cables = new Map<number, { link: Link; li: number; plan: NetworkPlan }[]>();
  for (const node of nodesWithOwnNicNames(config)) {
    const own = planForNode(config, node, plan);
    const samePorts = config.network.nodePorts?.[String(node)] === undefined;
    const laneOf = (link: Link): number => {
      // Only the names differ.
      if (samePorts) return lanes.findIndex((l) => l.link.members[0]!.ref === link.members[0]!.ref);
      for (const { role } of own.assignments.filter((a) => a.link === link.name)) {
        const on = plan.assignments.find((a) => a.role === role)?.link;
        const li = lanes.slice(0, common).findIndex((l) => l.link.name === on);
        // On the others that traffic shares the cable of the VMs; here it has one of its own, and the
        // line of the bridge would say that the VMs are on it (round 27).
        if (li >= 0 && lanes[li]!.link.bridge && !link.bridge) continue;
        if (li >= 0) return li;
      }
      // One to the internet router is another way than one over a switch.
      if (link.bridge)
        return lanes.findIndex((l) => l.link.bridge === link.bridge && l.link.to === link.to);
      return lanes.findIndex(
        (l) => !l.link.bridge && l.link.purposes.join() === link.purposes.join(),
      );
    };
    const mine = all(own).map((link) => {
      let li = laneOf(link);
      if (li < 0) {
        li = lanes.length;
        lanes.push({ key: `node${node}-${link.name}`, link, plan: own });
      }
      return { link, li, plan: own };
    });
    cables.set(
      node,
      mine.sort((a, b) => a.li - b.li),
    );
  }
  // One name for a lane is wrong as soon as a port on it is called otherwise.
  const mixed = [...cables.values()]
    .flat()
    .some(({ link, li }) => li >= common || link.name !== lanes[li]!.link.name);
  return { lanes, common, cables, mixed };
}

/** The line of the diagram that each link of a server ends on, by the link's name there. */
export function laneKeys(
  config: ProjectConfig,
  plan: NetworkPlan,
  node: number,
): Map<string, string> {
  const { lanes, common, cables } = lanesOf(config, plan);
  const mine = cables.get(node) ?? lanes.slice(0, common).map(({ link }, li) => ({ link, li }));
  return new Map(mine.map(({ link, li }) => [link.name, lanes[li]!.key]));
}

/** Roles each link carries, short (for the row detail). */
function linkDetail(
  l: Link,
  plan: NetworkPlan,
  t: TopologyTexts,
  sdnTags: string,
  /** The storages sharing the storage traffic, named when there are several (v1.13 item 4). */
  storageNames = '',
  /** Ceph's traffic is on it. */
  ceph = false,
  /** Without the bridge, where that stands beside it already. */
  bare = false,
  /** What a further bridge is for, as somebody has said. */
  calledSo: (bridge: string | undefined) => string = () => '',
): string {
  const vms = hasVms(l, plan);
  const tags = sdnTags ? ` (${t.sdnVlans(sdnTags)})` : '';
  const nets = plan.nets.filter((n) => n.link === l.name).map((n) => n.name || `VLAN ${n.vlan}`);
  const parts = l.purposes
    .flatMap((p) => (p === 'server' || (p === 'frontend' && !vms && bare) ? [] : [p]))
    .map((p) =>
      // prettier-ignore
      p === 'frontend' && !vms
      ? (l.bridge ?? t.purpose[p])
      : p === 'frontend' || p === 'bridge'
      ? `${l.bridge && !bare ? `${l.bridge} · ` : ''}${(p === 'bridge' && calledSo(l.bridge)) || t.purpose[p]}${p === 'frontend' ? tags : ''}`
      : p === 'storage' && storageNames
        ? `${t.purpose[p]} (${storageNames})`
        : t.purpose[p],
    );
  const extra = plan.assignments
    .filter((a) => a.link === l.name && (a.role === 'corosync0' || a.role === 'corosync1'))
    .map((a) => (a.role === 'corosync0' ? 'link0' : 'link1'));
  const roles = [...new Set(parts)];
  if (vms && !l.purposes.includes('frontend')) roles.push(`${t.purpose.frontend}${tags}`);
  const has = (role: string) => plan.assignments.some((a) => a.link === l.name && a.role === role);
  // What rides on a link that is there for something else.
  if (ceph && !l.purposes.includes('cephCluster')) roles.push('Ceph');
  if (has('storage') && !l.purposes.includes('storage'))
    roles.push(storageNames ? `${t.purpose.storage} (${storageNames})` : t.purpose.storage);
  if (has('migration') && !l.purposes.includes('storage')) roles.push(t.migration);
  if (has('management') && !l.purposes.includes('management')) roles.push(t.purpose.management);
  if (extra.length && !l.purposes.includes('corosync'))
    roles.push(t.corosyncLinks(extra.join('+')));
  roles.push(...nets);
  return roles.join(', ');
}

/** Splits a long detail at a comma outside of brackets, where the longer part is shortest. */
function twoLines(detail: string): { detail: string; detail2?: string } {
  if (detail.length <= DETAIL_CHARS) return { detail };
  const parts = detail.split(/, (?![^(]*\))/);
  const cuts = parts.slice(1).map((_, i) => ({
    detail: `${parts.slice(0, i + 1).join(', ')},`,
    detail2: parts.slice(i + 1).join(', '),
  }));
  const longest = (c: { detail: string; detail2: string }) =>
    Math.max(c.detail.length, c.detail2.length);
  return cuts.sort((a, b) => longest(a) - longest(b))[0] ?? { detail };
}

export interface TopologyOptions {
  /** Guests on the servers as last read, by the server's number. */
  guests?: Record<number, { on: number; all: number }>;
  /** Width to lay out for, in CSS pixels (the diagram's real width, so text keeps its size). */
  width?: number;
  /** Simulate this failure. */
  failure?: FailureScenario | null;
  /** What of the design is on the servers (onServers.ts): nothing else can fail. */
  real?: { config: ProjectConfig; plan: NetworkPlan };
  /** What the last read says about the devices; missing = only the design. */
  looks?: Looks | undefined;
  /** For a picture without what is only so today: the pools, without how full they are. */
  pools?: readonly PoolLook[];
}

/** The names of the two firewalls, when they have some. */
const pairName = (config: ProjectConfig): string | null => {
  const names = ['router', 'router-2'].map((k) => deviceName(config, k));
  return names.every(Boolean) ? names.join(' + ') : null;
};

export function buildTopology(
  config: ProjectConfig,
  plan: NetworkPlan = planNetwork(config),
  locale: Locale = 'en',
  {
    width = 760,
    failure: failureScenario = null,
    real = { config, plan },
    guests = {},
    looks,
    pools: given,
  }: TopologyOptions = {},
): Topology {
  const W = Math.max(360, Math.round(width));
  const wide = W >= WIDE;
  const t = MESSAGES[locale].engine.topology;
  const texts = t.front;
  const num = MESSAGES[locale].common.num;
  /** What no server told and nobody confirmed. */
  const assumed = new Set<QuestionId>(openQuestions(config));
  const d = plan.derived;
  const allHosts = allNodes(config);
  const { storage, backup, network, cluster } = config;
  /** VLAN tags of an SDN VLAN zone, shown on the lane that carries the guests. */
  const sdnTags =
    network.stack === 'sdn' && network.sdn.zoneType === 'vlan'
      ? [...network.sdn.vnets.map((v) => v.tag), ...guestVlans(config).map((v) => v.vlan)].join(', ') // prettier-ignore
      : '';
  /** The switches that carry the networks, by number. */
  const slotsOf = networkSwitches(config);
  const swCount = slotsOf.length;
  /** Pools and folders of single servers that Proxmox VE knows nothing of. */
  const pools = looks?.pools ?? given ?? [];
  const boxes: TopoBox[] = [];
  const edges: TopoEdge[] = [];
  const lanes: TopoLane[] = [];
  const junctions: TopoJunction[] = [];
  const { lanes: uplinks, common, cables: ownCables, mixed } = lanesOf(config, plan);
  const cephPublic = hasCeph(config);
  const storages = planStorages(config);
  const ethernet = storages.filter(onEthernet);
  const storageNames = ethernet.length > 1 ? ethernet.map((p) => p.id).join(', ') : '';
  // A NAS and an Ethernet SAN hang off the switches like any other host: their cables run up
  // a channel between the lane labels and the lanes. Switch B's cables lie inside A's.
  const switchedAt = new Map(
    switchedStorages(config).map((p) => [p.id, storageSwitches(config, p).toReversed()]),
  );
  const cableCount = [...switchedAt.values()].flat().length;
  const channel = cableCount ? cableCount * 5 + 4 : 0;

  /** A mesh has the colour of what runs over it, as every other link. */
  const meshTone: Tone = plan.mesh?.role === 'cephPublic' ? 'ceph' : 'storage';

  /** The two lines of a box: with a name, the device is called that, and what it is stands below. */
  const mainId = planStorages(config).find((p) => p.main)?.id ?? '';
  const named = (key: string, title: string, sub: string) => {
    const name = deviceName(config, key);
    return name ? { title: name, sub: `${title} · ${sub}` } : { title, sub };
  };

  // ---- Side boxes: the witness, the backup target(s) and the offsite copy
  const showWitness = d.isCluster && (d.hasQDevice || d.isEvenNodeCount);
  const witness: TopoBox | null = showWitness
    ? {
        id: 'qdevice',
        x: 0,
        y: 0,
        w: 0,
        h: 0,
        ...(d.hasQDevice
          ? named('qdevice', t.qdevice.title, cluster.qdeviceAddress || 'corosync-qnetd')
          : { title: t.qdevice.missingTitle, sub: t.qdevice.missingSub }),
        // What is missing is dashed and gets the sign of its finding; red is for failures only.
        tone: d.hasQDevice ? 'witness' : 'muted',
        traffic: ['witness'],
        dashed: !d.hasQDevice,
        steps: ['cluster'],
      }
    : null;
  // ---- What connects the networks: a box of its own, unless the switch does it
  const router = routerOf(config);
  const routed = routedNetworks(config, plan);
  const x = MESSAGES[locale].engine.router.box;
  const pair = router !== null && isRouterPair(router);
  const ownDevice = router !== null && isRouterDevice(router);
  const passing = routed.filter((n) => n.by === 'router' && !n.cut);
  /** What goes through it has the colours of its networks. */
  const passes: Traffic[] = [
    ...(passing.some((n) => n.key === 'vm' || n.vnet) ? (['vm'] as const) : []),
    ...(passing.some((n) => n.key === 'management' || n.key === 'oob') ? (['management'] as const) : []), // prettier-ignore
  ];
  const routerBox: TopoBox | null = router
    ? {
        ...{ id: 'router', x: 0, y: 0, w: 0, h: 0 },
        ...(ownDevice
          ? pair
            ? { title: pairName(config) ?? x.pair, sub: x.networks(passing.length) }
            : named('router', x[router.kind], x.networks(passing.length))
          : { title: pair ? x.vms : x.vm, sub: x.onCluster }),
        ...{ tone: 'muted', traffic: passes, dashed: !ownDevice, steps: ['network'] },
      }
    : null;
  /** Cables straight to the router of the internet line: a box for it, unless it is there already. */
  const direct = uplinks.filter((l) => l.link.to);
  const isInternet = router?.kind === 'router';
  const internetBox: TopoBox | null =
    direct.length > 0 && !isInternet
      ? {
          ...{ id: 'internet', x: 0, y: 0, w: 0, h: 0, title: x.router, sub: x.line },
          ...{ tone: 'muted', traffic: ['vm'], steps: ['network'] },
        }
      : null;
  const internet = isInternet ? routerBox : internetBox;
  const backups: TopoBox[] = [];
  const side = (
    id: string,
    { title, sub }: { title: string; sub: string },
    tone: Tone,
    dashed = false,
  ): TopoBox => ({
    id,
    x: 0,
    y: 0,
    w: 0,
    h: 0,
    title,
    sub,
    tone,
    traffic: ['backup'],
    dashed,
    steps: ['backup'],
  });
  if (d.usesPbs) {
    const placement = backup.pbsPlacement;
    const vm = placement === 'vm';
    backups.push(
      side(
        'pbs',
        named(
          'pbs',
          vm ? t.pbs.vmTitle : t.pbs.title,
          vm ? t.pbs.vmSub : placement === 'remote' ? t.pbs.remoteSub : t.pbs.dedicatedSub,
        ),
        'backup',
        vm,
      ),
    );
  }
  if (d.usesVeeam)
    backups.push(side('veeam', named('veeam', t.veeam.title, t.veeam.sub), 'backup'));
  // Not part of the plan: where it stands and how it is connected is not known here.
  if (d.usesOther)
    backups.push(
      side(
        'other-backup',
        { title: backup.product || t.otherBackup.title, sub: t.otherBackup.sub },
        'backup',
        true,
      ),
    );
  if (config.manager) {
    const { place } = config.manager;
    backups.push({
      ...side(
        'pdm',
        named('pdm', t.manager.title, t.manager.sub[place]),
        'management',
        place !== 'own',
      ),
      ...{ traffic: ['management'], steps: ['operations'] },
    });
  }
  if (!d.hasBackup) backups.push(side('no-backup', t.noBackup, 'muted', true));
  /** The box the copy at another place comes from; none when the backups lie on a storage. */
  const feeder = backups.filter((b) => ['pbs', 'veeam', 'other-backup'].includes(b.id)).at(-1);
  const offsite: TopoBox | null =
    d.hasBackup && backup.offsiteCopy
      ? {
          ...side('offsite', { title: deviceName(config, 'offsite') ?? t.offsite, sub: '' }, 'backup', true), // prettier-ignore
          // Copied from a storage, which has no box up here: then it says which.
          sub: feeder ? undefined : t.offsiteFrom(storageTargets(config).map((p) => p.id).join(', ')), // prettier-ignore
        }
      : null;
  /** Backup boxes with a cable of the plan (not a VM, another product or "no backup"). */
  const linked = (b: TopoBox) =>
    b.id !== 'no-backup' &&
    b.id !== 'other-backup' &&
    !(b.id === 'pdm' && config.manager?.place !== 'own') &&
    !(b.id === 'pbs' && backup.pbsPlacement === 'vm');

  // ---- Where the side boxes stand (v1.14 rooms)
  const qdeviceDual = witness !== null && qdeviceDualHomed(config);
  // Rooms A and B in use: drawn as two areas side by side; else the one in use (A by default).
  const twoRooms = roomInUse(config, 'a') && roomInUse(config, 'b');
  const soleRoom: 'a' | 'b' = !twoRooms && roomInUse(config, 'b') ? 'b' : 'a';
  const backupHostRoom: Room = config.rooms.backup;
  /** A side box's room; null for a marker that is no machine (no backup, PBS in a VM). */
  const placeOf = (b: TopoBox): Room | null => {
    if (b.id === 'qdevice') return d.hasQDevice ? qdeviceRoom(config) : null;
    if (b.id === 'pbs')
      return backup.pbsPlacement === 'remote'
        ? 'offsite'
        : backup.pbsPlacement === 'vm'
          ? null
          : backupHostRoom;
    if (b.id === 'other-backup') return productAway(config) ? 'offsite' : null;
    if (b.id === 'pdm') return managerRoom(config);
    if (b.id === 'veeam') return backupHostRoom;
    if (b.id === 'internet') return config.rooms.router ?? 'a';
    if (b.id === 'router') return ownDevice ? (config.rooms.router ?? 'a') : null;
    return null;
  };
  const hosts = [
    ...(internetBox ? [internetBox] : []),
    ...(routerBox ? [routerBox] : []),
    ...(witness ? [witness] : []),
    ...backups,
  ];
  // Wide: room C and the offsite places in a band on top; room A's hosts left, room B's
  // right (one room: the witness left, the backups right, as always).
  const inBand = (b: TopoBox) => wide && (placeOf(b) === 'c' || placeOf(b) === 'offsite');
  const leftHosts = wide
    ? hosts.filter((b) => {
        if (inBand(b)) return false;
        const room = placeOf(b);
        const left = b === witness || b === routerBox || b === internetBox;
        return twoRooms ? room === 'a' || (room === null && left) : left;
      })
    : [];
  const rightHosts = wide ? hosts.filter((b) => !inBand(b) && !leftHosts.includes(b)) : [];
  const bandGroups: { id: string; label: string; boxes: TopoBox[]; dashed?: boolean }[] = [];
  if (wide) {
    const c = hosts.filter((b) => placeOf(b) === 'c');
    if (c.length) bandGroups.push({ id: 'room-c', label: t.rooms.c, boxes: c });
    const inBuilding = offsite && config.rooms.offsite === 'building';
    if (inBuilding)
      bandGroups.push({
        id: 'room-building',
        label: t.rooms.building,
        boxes: [offsite],
        dashed: true,
      });
    const external = [
      ...hosts.filter((b) => placeOf(b) === 'offsite'),
      ...(offsite && !inBuilding ? [offsite] : []),
    ];
    if (external.length)
      bandGroups.push({
        id: 'room-external',
        label: t.rooms.external,
        boxes: external,
        dashed: true,
      });
  }

  // ---- The cables of the side boxes to the switches, planned before the bands are measured
  // Those that act as one stand beside each other.
  const together = slotsOf.map((i) => actsAsOneWith(config, i)[0]!);
  const inLine = slotsOf.toSorted((a, b) => together[slotsOf.indexOf(a)]! - together[slotsOf.indexOf(b)]! || a - b); // prettier-ignore
  const order = inLine.sort((a, b) =>
    wide && twoRooms
      ? Number(switchRoom(config, a) === 'b') - Number(switchRoom(config, b) === 'b')
      : 0,
  );
  const leftmost = order[0]!;
  const rightmost = order.at(-1)!;
  interface HostLink {
    box: TopoBox;
    id: string;
    target: number;
    second: boolean;
    tone: Tone;
    traffic?: Traffic[];
    dashed?: boolean;
    steps: WizardStep[];
  }
  const hostLinks: HostLink[] = [];
  /** The switch a device is drawn to first, and the one of its second cable. */
  const firstOf = (at: number[], home: number) => (at.includes(home) ? home : at[0]!);
  const secondOf = (at: number[], home: number) => at.find((i) => i !== firstOf(at, home));
  if (routerBox && ownDevice) {
    const [target, other] = routerSwitches(config) as [number, number?];
    const base = { box: routerBox, tone: passes[0] ?? ('muted' as Tone), traffic: passes, steps: ['network'] as WizardStep[] }; // prettier-ignore
    hostLinks.push({ ...base, id: 'router-link', target, second: false });
    if (other !== undefined)
      hostLinks.push({ ...base, id: 'router-link-b', target: other, second: true });
  }
  if (witness) {
    const tone: Tone = d.hasQDevice ? 'witness' : 'muted';
    const at = qdeviceSwitches(config);
    const target = firstOf(at, qdeviceSwitch(config));
    const base = {
      box: witness,
      tone,
      traffic: ['witness'] as Traffic[],
      steps: ['cluster'] as WizardStep[],
    };
    hostLinks.push({ ...base, id: 'qdevice-link', target, second: false, dashed: !d.hasQDevice });
    if (qdeviceDual && swCount > 1)
      hostLinks.push({
        ...base,
        tone: 'witness',
        id: 'qdevice-link-b',
        target: secondOf(at, qdeviceSwitch(config))!,
        second: true,
      });
  }
  /** Backup boxes with a second NIC on the other switch (`backup.dualUplink`). */
  const dual = backups.filter(
    (b) => linked(b) && (b.id === 'pbs' || b.id === 'veeam') && dualHomed(config, b.id),
  );
  for (const b of backups.filter(linked)) {
    if (b.id === 'pdm') {
      const base = {
        box: b,
        tone: 'management' as Tone,
        traffic: ['management'] as Traffic[],
        steps: ['operations'] as WizardStep[],
      };
      hostLinks.push({ ...base, id: 'pdm-link', target: managerSwitch(config), second: false });
      continue;
    }
    const at = b.id === 'pbs' || b.id === 'veeam' ? backupSwitches(config, b.id) : [backupSwitch(config)]; // prettier-ignore
    const target = firstOf(at, backupSwitch(config));
    const base = { box: b, tone: 'backup' as Tone, steps: ['backup'] as WizardStep[] };
    hostLinks.push({
      ...base,
      id: `${b.id}-link`,
      target,
      second: false,
      dashed: b.id === 'pbs' && backup.pbsPlacement === 'remote',
    });
    if (dual.includes(b) && swCount > 1)
      hostLinks.push({
        ...base,
        id: `${b.id}-link-a`,
        target: secondOf(at, target)!,
        second: true,
      });
  }
  /** Wide: a cable that runs beside its box straight into the switch next to it. */
  const besideSwitch = (l: HostLink) =>
    !l.second &&
    ((leftHosts.includes(l.box) && l.target === leftmost) ||
      (rightHosts.includes(l.box) && l.target === rightmost));
  // Over the top of the switches, one level each: side boxes' first (lowest), the band's last.
  const levelled = wide
    ? [
        ...hostLinks.filter((l) => !inBand(l.box) && !besideSwitch(l)),
        ...hostLinks.filter((l) => inBand(l.box)),
      ]
    : [];

  // ---- Vertical bands: (band or narrow side row) · switches · lanes · servers · storage
  let top = 16;
  const rooms: TopoRoom[] = [];
  if (wide && bandGroups.length) {
    const count = bandGroups.reduce((n, g) => n + g.boxes.length, 0);
    const inner = 12;
    const between = 28;
    const bw = Math.min(
      150,
      (W - 2 * PAD - inner * (count - bandGroups.length) - between * (bandGroups.length - 1)) /
        count,
    );
    const groupW = (g: (typeof bandGroups)[number]) =>
      g.boxes.length * bw + (g.boxes.length - 1) * inner;
    // Room C at the left, the offsite places at the right.
    let x = PAD;
    let xr =
      W -
      PAD -
      bandGroups
        .filter((g) => g.id !== 'room-c')
        .reduce((n, g) => n + groupW(g) + between, -between);
    for (const g of bandGroups) {
      const gx = g.id === 'room-c' ? x : xr;
      g.boxes.forEach((b, k) =>
        Object.assign(b, { x: gx + k * (bw + inner), y: top + ROOM_LABEL_H, w: bw, h: SIDE_H }),
      );
      boxes.push(...g.boxes);
      rooms.push({
        id: g.id,
        x: gx - ROOM_PAD,
        y: top,
        w: groupW(g) + 2 * ROOM_PAD,
        h: ROOM_LABEL_H + SIDE_H + ROOM_PAD,
        label: g.label,
        dashed: g.dashed,
      });
      if (g.id === 'room-c') x += groupW(g) + between;
      else xr += groupW(g) + between;
    }
    top += ROOM_LABEL_H + SIDE_H + ROOM_PAD + 18;
  }
  /** Where the frames of rooms A and B begin (wide). */
  const roomTop = top;
  if (wide) top += ROOM_LABEL_H + 4 + (levelled.length ? 6 * levelled.length : 0);
  const narrowSides = !wide && hosts.length > 0;
  if (narrowSides) {
    const row = [...hosts, ...(offsite ? [offsite] : [])];
    // Rooms are no areas here, so a device in another one than the servers says so.
    for (const b of hosts) {
      const room = placeOf(b);
      if (!room || (room === soleRoom && !twoRooms)) continue;
      const where = room === 'c' ? t.rooms.c : room === 'offsite' ? '' : t.failure.site.name(siteName(config, roomSite(room))); // prettier-ignore
      if (where) b.sub = [where, b.sub].filter(Boolean).join(' · ');
    }
    const gap = 12;
    const bw = (W - 2 * PAD - gap * (row.length - 1)) / row.length;
    row.forEach((b, i) => Object.assign(b, { x: PAD + i * (bw + gap), y: top, w: bw, h: SIDE_H }));
    boxes.push(...row);
    if (offsite && feeder) {
      const from = feeder;
      edges.push({
        id: 'offsite-sync',
        d: `M${from.x + from.w} ${from.y + from.h / 2} H${offsite.x}`,
        tone: 'backup',
        dashed: true,
        steps: ['backup'],
        joins: [from.id, 'offsite'],
      });
    }
    top += SIDE_H + 26;
  }
  const switchY = top;
  const detailOf = (l: Link, p: NetworkPlan, bare = false) =>
    linkDetail(l, p, t, sdnTags, storageNames, linkTraffic(l, p, cephPublic).includes('ceph'), bare, (b) => config.network.bridges?.find((x) => x.name === b)?.note ?? ''); // prettier-ignore
  /** What a lane is called where the servers call their ports differently: by its network. */
  const networkOf = ({ link, plan: p }: LaneLink): string => link.bridge ?? detailOf(link, p, true);
  /** The speed, when it is the same on every server that is on it. */
  const speedOf = (li: number): string => {
    const all = allHosts.slice(0, d.nodeCount).flatMap((h) => {
      const own = ownCables.get(h.index);
      if (own) return own.filter((c) => c.li === li).map((c) => linkSpeed(c.link));
      return li < common ? [linkSpeed(uplinks[li]!.link)] : [];
    });
    return new Set(all).size === 1 ? ` ${all[0]!}` : '';
  };
  const details = uplinks.map((l) => {
    if (!wide) return null;
    if (mixed && !l.link.bridge) return { detail: '' };
    return twoLines(detailOf(l.link, l.plan, mixed));
  });
  // As wide as the longest label needs, within reason.
  const labelChars = Math.max(
    0,
    ...details.flatMap((x) => [x?.detail, x?.detail2]).map((x) => x?.length ?? 0),
  );
  /** Networks as names are longer than ports; the names of ports always fit. */
  const nameChars = mixed ? Math.max(0, ...uplinks.map((l, li) => `${networkOf(l)}${speedOf(li)}`.length)) : 0; // prettier-ignore
  const labelW = Math.min(
    224,
    Math.max(160, Math.ceil(Math.max(labelChars * 5.4, nameChars * 6.6)) + 26),
  );
  const networkChars = mixed ? Math.max(...uplinks.map((l) => networkOf(l).length)) : 0;
  const gutter = (wide ? labelW : Math.min(84, Math.max(54, networkChars * 6 + 24))) + channel;
  const areaL = PAD + gutter;
  const areaR = W - PAD;

  // ---- Server slots (their x only; the row's y follows the lanes)
  const gap = wide ? 20 : 12;
  const minCard = wide ? MIN_NODE_W.wide : MIN_NODE_W.narrow;
  const tileMin = wide ? TILE.wide : TILE.narrow;
  // The servers of room A first, then those of room B (each server picks its room).
  const inRoom = (site: 0 | 1) =>
    allHosts.slice(0, d.nodeCount).filter((h) => siteOf(config, h.index) === site);
  const ordered = [...inRoom(0), ...inRoom(1)];
  const countA = inRoom(0).length;
  // A room in use without servers gets a column of its own beside them (wide).
  const emptyRoom: 'a' | 'b' | null =
    wide && twoRooms ? (countA === 0 ? 'a' : countA === ordered.length ? 'b' : null) : null;
  // What the switches of a room need beside its hosts' column (room A's stands in the gutter).
  const sideW = 150;
  const swGap = swCount > 2 ? 16 : 28;
  const switchRowW = (room: 'a' | 'b') => {
    const count = order.filter((i) => switchRoom(config, i) === room).length;
    const beside =
      room === 'a'
        ? leftHosts.length
          ? Math.max(0, PAD + sideW + 28 - areaL)
          : 0
        : rightHosts.length
          ? sideW + (count ? 28 : 0)
          : 0;
    return count * MIN_SWITCH_W + Math.max(0, count - 1) * swGap + beside + (count ? 14 : 0);
  };
  const EMPTY_W = emptyRoom ? Math.max(180, switchRowW(emptyRoom)) : 0;
  const srvL = emptyRoom === 'a' ? areaL + EMPTY_W + gap * 2 : areaL;
  const srvR = emptyRoom === 'b' ? areaR - EMPTY_W - gap * 2 : areaR;
  const fits = Math.floor((srvR - srvL + gap) / (minCard + gap));
  const grouped = d.nodeCount > Math.max(2, Math.min(MAX_CARDS, fits));
  // One card for each server, or one for all servers of a room.
  const cards = grouped
    ? (twoRooms ? [inRoom(0), inRoom(1)] : [ordered]).filter((hosts) => hosts.length > 0)
    : ordered.map((h) => [h]);
  const slots = cards.length;
  const minW = grouped ? 2 * tileMin + TILE.gap + 16 : minCard;
  // Two rooms: a wider gap before the first server of room B, when it is drawn.
  const splitAt = twoRooms && !emptyRoom ? (grouped ? 1 : countA) : Infinity;
  const siteGap = splitAt > 0 && splitAt < slots ? gap * 2 : 0;
  /** The room of each slot. */
  const slotSite = (i: number): 0 | 1 => siteOf(config, cards[i]![0]!.index);
  /** Slots that stand in room A when both rooms have some. */
  const inA = twoRooms
    ? Array.from({ length: slots }, (_, i) => i).filter((i) => slotSite(i) === 0).length
    : slots;
  const split = inA > 0 && inA < slots;
  const row = (count: number, w: number) => count * w + (count - 1) * gap;
  // Each room is as wide as its servers or its switches need. A drawing too narrow for both
  // is laid out wider (and scaled down when shown).
  const needA = split ? Math.max(row(inA, minW), wide ? switchRowW('a') : 0) : 0;
  const needB = split ? Math.max(row(slots - inA, minW), wide ? switchRowW('b') : 0) : 0;
  const missing = split
    ? needA + needB + siteGap + gap - (srvR - srvL)
    : emptyRoom
      ? row(slots, minW) - (srvR - srvL)
      : 0;
  if (wide && missing > 0.5)
    return buildTopology(config, plan, locale, {
      width: W + Math.ceil(missing),
      failure: failureScenario,
      guests,
      looks,
    });
  const evenW = Math.min(
    grouped ? Infinity : 240,
    (srvR - srvL - gap * (slots - 1) - siteGap) / slots,
  );
  const evenX0 = srvL + (srvR - srvL - (evenW * slots + gap * (slots - 1) + siteGap)) / 2;
  /** The line between the rooms' areas: between their servers, moved when a room needs more. */
  const half = (gap + siteGap) / 2;
  const splitX =
    emptyRoom === 'a'
      ? areaL + EMPTY_W + gap
      : emptyRoom === 'b'
        ? areaR - EMPTY_W - gap
        : split
          ? Math.min(
              Math.max(evenX0 + row(inA, evenW) + half, wide ? srvL + needA + half : 0),
              wide ? srvR - needB - half : Infinity,
            )
          : undefined;
  // Servers are equally wide in both rooms, each room's in the middle of its area.
  const areas =
    split && splitX !== undefined
      ? [
          { lo: srvL, hi: splitX - half, count: inA },
          { lo: splitX + half, hi: srvR, count: slots - inA },
        ]
      : [{ lo: srvL, hi: srvR, count: slots }];
  const nodeW = Math.min(evenW, ...areas.map((a) => (a.hi - a.lo - gap * (a.count - 1)) / a.count));
  const slotX = (i: number) => {
    const second = areas.length > 1 && i >= inA;
    const a = areas[second ? 1 : 0]!;
    const x0 = a.lo + (a.hi - a.lo - row(a.count, nodeW)) / 2;
    return x0 + (second ? i - inA : i) * (nodeW + gap);
  };

  // ---- Side columns and switches (wide: room A's hosts left, room B's right)
  let midL = areaL;
  let midR = areaR;
  const column = (list: TopoBox[], x: number) => {
    const bh = list.length > 1 ? 30 : BESIDE_H;
    list.forEach((b, i) => Object.assign(b, { x, y: switchY + i * (bh + 6), w: sideW, h: bh }));
    boxes.push(...list);
  };
  if (leftHosts.length) {
    column(leftHosts, PAD);
    midL = Math.max(areaL, PAD + sideW + 28);
  }
  if (rightHosts.length) {
    column(rightHosts, W - PAD - sideW);
    midR = W - PAD - sideW - 28;
  }
  const capsOf = (i: number) =>
    [
      canVlan(config, i) ? t.switchCaps.vlan : t.switchCaps.noVlan,
      canLacp(config, i) ? t.switchCaps.lacp : t.switchCaps.noLacp,
      ...(i < 2 && (network.router?.kind === 'switch' || routed.some((n) => n.by === 'switch'))
        ? [x.switch]
        : []),
    ].join(' · ');
  // Two rooms (wide): every switch stands over its own room's servers.
  const swBands: { lo: number; hi: number; list: number[] }[] =
    wide && twoRooms && splitX !== undefined
      ? [
          {
            lo: midL,
            hi: Math.min(midR, splitX - 14),
            list: order.filter((i) => switchRoom(config, i) === 'a'),
          },
          {
            lo: Math.max(midL, splitX + 14),
            hi: midR,
            list: order.filter((i) => switchRoom(config, i) === 'b'),
          },
        ].filter((b) => b.list.length > 0)
      : [{ lo: midL, hi: midR, list: order }];
  // More than two need more room than there may be: laid out wider, and scaled down when shown.
  const short = Math.max(
    ...swBands.map(
      (b) => b.list.length * MIN_SWITCH_W + (b.list.length - 1) * swGap - (b.hi - b.lo),
    ),
  );
  if (swCount > 2 && short > 0.5)
    return buildTopology(config, plan, locale, {
      width: W + Math.ceil(short) * swBands.length,
      failure: failureScenario,
      guests,
      looks,
    });
  const swXs: number[] = [];
  const swWs: number[] = [];
  for (const b of swBands) {
    const swW = Math.min(230, (b.hi - b.lo - swGap * (b.list.length - 1)) / b.list.length);
    const total = swW * b.list.length + swGap * (b.list.length - 1);
    const x0 = b.lo + (b.hi - b.lo - total) / 2;
    b.list.forEach((i, k) => {
      swXs[i] = x0 + k * (swW + swGap);
      swWs[i] = swW;
    });
  }
  /** What somebody plugged in beside the plan, such as an access point: by name, as far as there is room. */
  const withPlugged = (i: number, sub: string): string => {
    const names = (config.switchFaces?.own ?? []).flatMap((o) => (!o.far && switchIndex(o.on) === i && o.name.trim() ? [o.name.trim()] : [])); // prettier-ignore
    if (names.length === 0) return sub;
    const room = Math.floor(swWs[i]! / 6.4);
    const all = `${sub} · + ${names.join(', ')}`;
    const short = `${sub} · + ${t.devices(names.length)}`;
    return all.length <= room ? all : short.length <= room ? short : sub;
  };
  const switches: TopoBox[] = [];
  /** By number, as they can have gaps. */
  const switchAt = new Map<number, TopoBox>();
  for (const i of slotsOf) {
    const acts = actsAsOneWith(config, i).length > 1;
    const sw: TopoBox = {
      id: `switch${i}`,
      x: swXs[i]!,
      y: switchY,
      w: swWs[i]!,
      h: SWITCH_H,
      ...named(
        switchKey(i),
        allSwitches(config).length > 1
          ? t.switchTitleRedundant(letterOf(config, i))
          : t.switchTitle,
        withPlugged(
          i,
          [acts ? t.switchSubRedundant(capsOf(i)) : capsOf(i), assumed.has('switches') && t.assumed]
            .filter(Boolean)
            .join(' · '),
        ),
      ),
      dashed: assumed.has('switches'),
      tone: 'muted',
      steps: ['network'],
    };
    switches.push(sw);
    switchAt.set(i, sw);
  }
  boxes.push(...switches);
  /** The cables between two switches: of those that act as one, and those plugged in by hand. */
  const pairs = peerPairs(config);
  const byHand = plainLinks(config).map((l) => l.pair).filter((p) => p.every((i) => switchAt.has(i))); // prettier-ignore
  const sameTwo = (a: [number, number], b: [number, number]) => a.every((i) => b.includes(i));
  const between = [...pairs, ...byHand].filter((p, i, all) => all.findIndex((x) => sameTwo(x, p)) === i); // prettier-ignore
  const isl = between.map((pair, k) => ({ pair, id: k ? `isl-${k + 1}` : 'isl' }));
  for (const { pair, id } of isl) {
    const [a, b] = pair.map((i) => switchAt.get(i)!).sort((p, q) => p.x - q.x) as [TopoBox, TopoBox]; // prettier-ignore
    const beside = !switches.some((s) => s.x > a.x && s.x < b.x);
    const under = a.y + a.h + 5;
    edges.push({
      id,
      d: beside
        ? `M${a.x + a.w} ${a.y + a.h / 2} H${b.x}`
        : `M${a.x + a.w - 6} ${a.y + a.h} V${under} H${b.x + 6} V${b.y + b.h}`,
      tone: 'muted',
      width: 3,
      steps: ['network'],
      joins: pair.map((i) => `switch${i}`),
    });
  }

  // Witness and backups reach the switches: beside them, over the top or down from the band
  // (wide), or down from the row above (narrow).
  const arrivals = new Map<number, number>();
  /** Where a cable meets the top of its switch: one beside the other from the middle. */
  const arrive = (si: number) => {
    const sw = switchAt.get(si)!;
    const k = arrivals.get(si) ?? 0;
    arrivals.set(si, k + 1);
    return Math.min(sw.x + sw.w / 2 + (k % 2 ? -1 : 1) * Math.ceil(k / 2) * 8, sw.x + sw.w - 8);
  };
  /** Cables already leaving a box's top edge. */
  const exits = new Map<TopoBox, number>();
  hostLinks.forEach((l) => {
    const b = l.box;
    const sw = switchAt.get(l.target)!;
    let d: string;
    if (!wide) {
      const cx = b.x + b.w / 2 + (l.second ? (b === witness ? 12 : -12) : 0);
      const k = backups.indexOf(b);
      const inset = 14 + Math.max(0, k) * 8;
      const tx = Math.min(Math.max(cx, sw.x + inset), sw.x + sw.w - inset);
      const level = b === witness ? (l.second ? 21 : 16) : 9;
      d = `M${cx} ${b.y + b.h} V${switchY - level} H${tx} V${switchY}`;
    } else if (besideSwitch(l)) {
      const y = Math.min(b.y + b.h / 2, switchY + SWITCH_H - 8);
      d = leftHosts.includes(b) ? `M${b.x + b.w} ${y} H${sw.x}` : `M${b.x} ${y} H${sw.x + sw.w}`;
    } else {
      const k = levelled.indexOf(l);
      const level = switchY - 6 - k * 6;
      const tx = arrive(l.target);
      if (inBand(b)) {
        const cx = b.x + b.w / 2 + (l.second ? 12 : 0);
        d = `M${cx} ${b.y + b.h} V${level} H${tx} V${switchY}`;
      } else if (b.y <= switchY) {
        // The top box of a column: up out of its top edge, one cable beside the other.
        const n = exits.get(b) ?? 0;
        exits.set(b, n + 1);
        const cx = b.x + b.w / 2 + (n % 2 ? -1 : 1) * Math.ceil(n / 2) * 12;
        d = `M${cx} ${b.y} V${level} H${tx} V${switchY}`;
      } else {
        // A lower box: out of its outer side, up past the box above and over the top.
        const left = leftHosts.includes(b);
        const outer = left ? b.x - 4 : b.x + b.w + 4;
        d = `M${left ? b.x : b.x + b.w} ${b.y + 10} H${outer} V${level} H${tx} V${switchY}`;
      }
    }
    edges.push({
      id: l.id,
      d,
      tone: l.tone,
      ...(l.traffic && { traffic: l.traffic }),
      ...(l.dashed && { dashed: true }),
      steps: l.steps,
      joins: [b.id, sw.id],
    });
  });
  // The offsite copy (wide): fed by the last backup box, from wherever it stands.
  if (wide && offsite && feeder) {
    const from = feeder;
    const ox = offsite.x + offsite.w / 2;
    const oy = offsite.y + offsite.h;
    const row = bandGroups.flatMap((g) => g.boxes);
    const fi = row.indexOf(from);
    const oi = row.indexOf(offsite);
    const d =
      fi >= 0 && Math.abs(fi - oi) === 1
        ? fi < oi
          ? `M${from.x + from.w} ${from.y + from.h / 2} H${offsite.x}`
          : `M${from.x} ${from.y + from.h / 2} H${offsite.x + offsite.w}`
        : fi >= 0
          ? `M${from.x + from.w / 2 - 12} ${from.y + from.h} V${oy + 9} H${ox} V${oy}`
          : // Up from the corner away from the room's name (left column) or the switches.
            `M${leftHosts.includes(from) ? from.x + from.w - 10 : from.x + 30} ${from.y} V${oy + 9} H${ox} V${oy}`;
    edges.push({ id: 'offsite-sync', d, tone: 'backup', dashed: true, steps: ['backup'], joins: [from.id, 'offsite'] }); // prettier-ignore
  }

  // ---- Lanes, one per uplink
  // Below the switches and anything beside them (the offsite copy hangs lower).
  const cableLevel = (c: number) => switchY + SWITCH_H + 8 + (cableCount - 1 - c) * 5;
  const laneTop = Math.max(
    Math.max(switchY + SWITCH_H, ...boxes.map((b) => b.y + b.h)) + 28,
    cableCount ? cableLevel(0) + 16 : 0,
  );
  const laneGap = details.some((x) => x?.detail2) ? LANE_GAP_LONG : LANE_GAP;
  const laneY = (li: number) => laneTop + li * laneGap;
  const nodeY = uplinks.length ? laneY(uplinks.length - 1) + 32 : switchY + SWITCH_H + 40;

  const faces = switchFaces(config, plan, {}, locale);
  const slower = new Map(slowPorts(faces).map(({ port }) => [port.cable!.key, port.speed]));
  // ---- Servers
  /** Cables of a server: its links, and the lane each one ends on. */
  const cablesOf = (node: number) =>
    ownCables.get(node) ??
    uplinks.slice(0, common).map(({ link, plan: p }, li) => ({ link, li, plan: p }));
  /** A group is wired like most servers: by the common plan. */
  const cablesOfCard = (hosts: typeof ordered) => cablesOf(grouped ? -1 : hosts[0]!.index);
  /** What really goes through on this server: without ports that have no cable, as fast as the switch. */
  const nowOn = (l: Link, node: number): string => {
    const cabled = l.members.filter((m) => !isWithoutCable(config, node, m.ref));
    if (node === 0 || cabled.length === 0) return linkLabel(l);
    const speeds = cabled.map((m) => slower.get(`server-${node}/${m.ref}`) ?? m.speed);
    const speed = speeds.reduce((a, b) => (NIC_SPEED_GBPS[b] < NIC_SPEED_GBPS[a] ? b : a));
    return `${l.name} ${cabled.length > 1 ? `${cabled.length}×` : ''}${NIC_SPEED_LABEL[speed].replace(' GbE', 'G')}`;
  };
  const rowsOf = (cables: ReturnType<typeof cablesOf>, p: NetworkPlan, node = 0): TopoRow[] => [
    ...cables.map(({ link: l, li }) => ({
      label: nowOn(l, node),
      // What runs there stands at the lane.
      detail: mixed && wide ? (l.bridge ?? networkOf(uplinks[li]!)) : detailOf(l, p),
      tone: linkTone(l),
      traffic: linkTraffic(l, p, cephPublic),
      link: uplinks[li]!.key,
    })),
    ...(p.mesh
      ? [
          {
            label: p.mesh.ports.join(' '),
            detail: p.mesh.role === 'cephPublic' ? t.meshRow.ceph : t.meshRow.storage,
            tone: meshTone,
            link: 'mesh',
          },
        ]
      : []),
    ...p.links
      .filter((l) => l.purposes.includes('unused'))
      .map((l) => ({
        label: linkLabel(l),
        detail: t.purpose.unused,
        tone: 'muted' as Tone,
      })),
  ];
  // Wide, the lanes name the common ports and what they carry: the card has only what they do not.
  const cardRows = (node: number): TopoRow[] => {
    const cables = cablesOf(node);
    const own = ownCables.has(node) ? planForNode(config, node, plan) : plan;
    const all = rowsOf(cables, own, node);
    return wide && !mixed && own === plan ? all.slice(cables.length) : all;
  };
  const hardwareOf = (node: number): string[] => {
    const { cores, ramPerNodeGb } = nodeCompute(config, node);
    return [
      ...(cores ? [t.facts.cores(cores)] : []),
      ...(ramPerNodeGb ? [t.facts.ram(num(String(ramPerNodeGb)))] : []),
    ];
  };
  const factsOf = (node: number): string[] => {
    const hardware = hardwareOf(node);
    const g = guests[node];
    return [
      ...(nodeW < 150 ? hardware : hardware.length ? [hardware.join(' · ')] : []),
      ...(g ? [t.facts.guests(g.all, g.on)] : []),
    ];
  };
  // Long names: the address goes on a line of its own.
  const longest = Math.max(...allHosts.map((h) => h.hostname.length));
  const stacked = !grouped && (nodeW < 150 || longest * 6.7 + 95 > nodeW);
  /** Of a group: the hardware when all have the same, and all guests together. */
  const groupFacts = (hosts: typeof ordered): string[] => {
    const same = [...new Set(hosts.map((h) => hardwareOf(h.index).join(' · ')))];
    const known = hosts.flatMap((h) => guests[h.index] ?? []);
    const sum = (of: 'all' | 'on') => known.reduce((n, g) => n + g[of], 0);
    return [
      ...(same.length === 1 && same[0] ? [t.facts.each(same[0])] : []),
      ...(known.length === hosts.length ? [t.facts.guests(sum('all'), sum('on'))] : []),
    ];
  };
  /** Of a group whose servers call their ports differently: the networks they are on. */
  const groupRows = (): TopoRow[] => {
    if (!mixed) return rowsOf(cablesOf(-1), plan).slice(wide ? common : 0);
    if (wide) return [];
    return uplinks.map((l, li) => ({
      label: `${networkOf(l)}${speedOf(li)}`,
      detail: l.link.bridge ? detailOf(l.link, l.plan, true) : '',
      tone: linkTone(l.link),
      traffic: linkTraffic(l.link, l.plan, cephPublic),
      link: l.key,
    }));
  };
  const cardOf = (hosts: typeof ordered) =>
    grouped
      ? { facts: groupFacts(hosts), rows: groupRows() }
      : { facts: factsOf(hosts[0]!.index), rows: cardRows(hosts[0]!.index) };
  /** The disks of a server as designed, and what was read beyond them as free. */
  const disksOf = (node: number): { used: PartOf[]; free: PartOf[] } => {
    const same = (n: number, part: PartOf) => Array.from({ length: n }, () => ({ ...part }));
    const key = (group: string) => `disk:${node}:${group}`;
    const boot = config.meta.unread?.includes('read.boot-disk') ? 0 : storage.bootDisk === 'zfs-mirror' ? 2 : 1; // prettier-ignore
    const used = same(boot, { about: texts.boot, tone: 'muted', key: key('boot') });
    for (const p of storages) {
      const set =
        p.kind === 'ceph'
          ? storageNodes(config, p).includes(node)
            ? { disks: osdLayout(config, node).osdsPerNode, sizeTb: osdLayout(config, node).osdSizeTb, media: osdLayout(config, node).media } // prettier-ignore
            : null
          : disksOn(config, p, node);
      if (!set) continue;
      const tone: Tone = p.kind === 'ceph' ? 'ceph' : 'storage';
      used.push(
        ...same(set.disks, {
          about: `${p.id}: ${describeDisks(set, locale)}`,
          tone,
          key: key(p.id),
        }),
      );
    }
    for (const p of pools.filter((x) => x.node === node))
      used.push(
        ...p.set.map((x) => ({
          about: `${p.name}: ${describeDisks({ disks: 1, ...x }, locale)}`,
          ...{ tone: 'storage' as const, key: key(p.name) },
        })),
      );
    const more = Math.max(0, (looks?.disks[node] ?? 0) - used.length);
    return { used, free: same(more, { about: texts.freeDisk, tone: 'muted', free: true }) };
  };
  const lightAt = (id: string, x: number, y: number): { light?: Light } => {
    const state: LightState | undefined = looks?.lights[id];
    return state ? { light: { x, y, state } } : {};
  };
  const tileCols = Math.max(1, Math.floor((nodeW - 16 + TILE.gap) / (tileMin + TILE.gap)));
  const tileW = (nodeW - 16 - (tileCols - 1) * TILE.gap) / tileCols;
  const tilesH = grouped
    ? Math.max(...cards.map((c) => Math.ceil(c.length / tileCols))) * (TILE.h + TILE.gap) + 2
    : 0;
  const mostRows = Math.max(
    ...cards.map((c) => cardOf(c)).map((c) => c.facts.length + c.rows.length),
  );
  const nodeH = 40 + (stacked ? 12 : 0) + mostRows * ROW_H + 6 + (grouped ? tilesH : DISKS_H);
  const portX = (x: number, w: number, i: number, n: number) => x + ((i + 1) * w) / (n + 1);
  const nodes: TopoNode[] = cards.map((hosts, i) => {
    const x = slotX(i);
    const h = hosts[0]!;
    const { facts, rows } = cardOf(hosts);
    const tilesY = nodeY + 40 + (facts.length + rows.length) * ROW_H;
    const strip = { x, y: nodeY + nodeH - DISKS_H, w: nodeW, h: DISKS_H };
    return {
      id: grouped ? `group${i}` : `node${h.index}`,
      servers: hosts.map((x) => x.index),
      ...(grouped && {
        tiles: hosts.map((host, k) => {
          const tx = x + 8 + (k % tileCols) * (tileW + TILE.gap);
          const ty = tilesY + Math.floor(k / tileCols) * (TILE.h + TILE.gap);
          return {
            node: host.index,
            disks: [],
            ...lightAt(`server-${host.index}`, tx + tileW - 8, ty + TILE.h - 7),
            x: tx,
            y: ty,
            w: tileW,
            h: TILE.h,
            title: shortName(host.hostname, Math.max(6, Math.floor((tileW - 14) / 6))),
            sub:
              ownCables.has(host.index) && config.network.nodePorts?.[String(host.index)]
                ? t.ownPorts
                : (roleIp(plan, 'management', host) ?? ''),
          };
        }),
      }),
      x,
      y: nodeY,
      w: nodeW,
      h: nodeH,
      title: grouped
        ? t.serverGroup(hosts.length)
        : shortName(h.hostname, Math.max(6, Math.floor((nodeW - 20) / 6.7))),
      sub: grouped ? '' : (roleIp(plan, 'management', h) ?? ''),
      ...(!grouped && {
        front: { ...strip, parts: [] },
        ...lightAt(`server-${h.index}`, x + nodeW - 10, strip.y + DISKS_H / 2),
      }),
      tone: 'muted',
      facts,
      rows,
      stacked,
      ports: cablesOfCard(hosts).map(({ link: l, li, plan: own }, k, all) => ({
        x: portX(x, nodeW, k, all.length),
        // The servers of a group may call it differently.
        label: grouped && mixed ? networkOf(uplinks[li]!) : l.name,
        tone: linkTone(l),
        traffic: linkTraffic(l, own, cephPublic),
        // The lane, so that a simulated failure of the shared network finds the port.
        link: uplinks[li]!.key,
      })),
      steps: ['cluster'],
    };
  });
  // Their disks, of all servers at once: two that are the same look the same.
  if (grouped) {
    const tiles = nodes.flatMap((n) => n.tiles!);
    placeParts(
      tiles.map((x) => ({
        ...disksOf(x.node),
        area: { x: x.x + 7, y: x.y + 29, w: x.w - 24, h: 5 },
      })),
      TILE_DISKS,
    ).forEach((parts, i) => (tiles[i]!.disks = parts));
  } else
    placeParts(
      nodes.map(({ servers, front }) => ({
        ...disksOf(servers[0]!),
        area: { x: front!.x + 10, y: front!.y + 3, w: front!.w - 30, h: DISKS_H - 6 },
      })),
      DISKS,
    ).forEach((parts, i) => (nodes[i]!.front!.parts = parts));
  const drawnNodes = nodes;

  // ---- Wiring: switch drops and server risers, all straight
  const nodePortXs = drawnNodes.flatMap((n) => n.ports.map((p) => p.x));
  /** Moves a switch port off any server port, so a drop never hides a riser. */
  const clear = (x: number, min: number, max: number) => {
    let out = x;
    for (let k = 0; k < 8 && nodePortXs.some((p) => Math.abs(p - out) < 5); k++)
      out = out + 7 <= max ? out + 7 : Math.max(min, out - 14);
    return out;
  };
  // The cabling the plan prescribes (prep.switches), so the failure simulation is real.
  const cabling = switchCabling(config, plan);
  // Cables of single servers can go elsewhere: the lane reaches those switches, too.
  const elsewhere = Object.keys(config.network.nodeSwitches ?? {})
    .map(Number)
    .filter((n) => ordered.some((h) => h.index === n))
    .flatMap((n) =>
      cablesOf(n).map((c) => ({
        li: c.li,
        at: switchCabling(config, c.plan, n)[c.link.name] ?? [],
      })),
    );
  const reach = uplinks.map((l, li) => {
    const shared = switchesOf(
      l.plan === plan ? cabling : switchCabling(config, l.plan),
      l.link.name,
    );
    const more = elsewhere.filter((x) => x.li === li).flatMap((x) => x.at);
    return more.length > 0 ? [...new Set([...shared, ...more])].sort((a, b) => a - b) : shared;
  });
  const laneXs: number[][] = uplinks.map(() => []);

  // ---- The ports of the switches: those of a network together, then the other devices. Only as
  // many free ones as somebody said the switch has.
  const main = planStorages(config).find((p) => p.main);
  const boxOf = (p: PlanStorage) => (p.main ? 'shared-storage' : `extra-${p.index}`);
  /** The box whose port for remote maintenance this is: `nas-tank`, `san-lvmA-B`, `bmc-pbs`. */
  const maintained = (id: string): string => {
    const at = allSwitches(config).find((i) => switchKey(i) === id);
    if (at !== undefined)
      return at === THIRD_SWITCH && onlyForMaintenance(config) ? 'oob' : `switch${at}`;
    const p = storages.find((x) => id === `nas-${x.id}` || id.startsWith(`san-${x.id}`));
    if (!p) return id.replace(/^bmc-/, '');
    const side = p.main && isMetro(storage) ? id.slice(`san-${p.id}`.length)[0] : undefined;
    return side ? `san-${side.toLowerCase()}` : boxOf(p);
  };
  const portsOf = (si: number, sw: TopoBox) => {
    const face = faces.find((f) => f.id === (sw.id === 'oob' ? 'oob' : switchId(si)));
    const list = (face?.cables ?? []).map((c) => {
      const about = [cableName(c), c.row && c.row.link !== c.row.port ? c.row.link : ''].filter(Boolean).join(' · '); // prettier-ignore
      const [device = '', ref] = c.key.split('/');
      const node = c.of === 'server' ? Number(device.slice('server-'.length)) : undefined;
      if (node !== undefined && sw.id !== 'oob') {
        const cable = cablesOf(node).find((x) => x.link.members.some((m) => m.ref === ref));
        const member = cable?.link.members.findIndex((m) => m.ref === ref) ?? 0;
        const own = { key: `plug:${sw.id}:${c.key}`, about, owner: { node, member } };
        const part: PartOf = cable
          ? {
              ...{ ...own, tone: linkTone(cable.link), link: uplinks[cable.li]!.key },
              traffic: linkTraffic(cable.link, cable.plan, cephPublic),
            }
          : { ...own, tone: 'muted' };
        return { key: c.key, part, rank: cable?.li ?? uplinks.length };
      }
      const storage = storages.find((p) => device === `nas-${p.id}` || device === `san-${p.id}`);
      const [tone, traffic]: [Tone, Traffic[]] = storage
        ? ['storage', ['storage']]
        : device === 'pbs' || device === 'veeam'
          ? ['backup', ['backup']]
          : device === 'qdevice'
            ? ['witness', ['witness']]
            : device.startsWith('router')
              ? [passes[0] ?? 'muted', passes]
              : device === 'pdm' || c.of === 'mgmt' || c.of === 'server'
                ? ['management', ['management']]
                : ['muted', []];
      const rank = uplinks.length + (['device', 'server', 'mgmt', 'peer', 'own'].indexOf(c.of) + 1);
      const owner = storage ? boxOf(storage) : device.startsWith('router') ? 'router' : device;
      // The port for remote maintenance of a server is no part of its networks.
      const behind = /^(?:server|bmc)-(\d+)$/.exec(c.of === 'mgmt' ? (ref ?? '') : device)?.[1];
      const part: PartOf = {
        ...{ key: `plug:${sw.id}:${c.key}`, about, tone, traffic },
        owner: behind
          ? { behind: Number(behind) }
          : c.of === 'mgmt'
            ? { device: maintained(ref ?? ''), care: true }
            : { device: owner },
      };
      return { key: c.key, part, rank };
    });
    const sorted = list.toSorted((a, b) => a.rank - b.rank);
    // The number of ports that is asked for is that of the switches of the cluster.
    const total = face?.ports.length || (sw.id === 'oob' ? 0 : network.switch.portsPerSwitch);
    const free = Array.from({ length: Math.max(0, total - sorted.length) }, (): PartOf => ({
      ...{ about: texts.freePort, tone: 'muted', free: true },
    }));
    const strip = { x: sw.x, y: sw.y + sw.h - PORTS_H, w: sw.w, h: PORTS_H };
    const area = { x: sw.x + 14, y: strip.y + 2, w: sw.w - 28, h: PORTS_H - 4 };
    // Somebody has said which ports there are: each cable is in the port it has on that page.
    const byKey = new Map(list.map((x) => [x.key, x]));
    const order = face?.ports.length
      ? face.ports.map((p) => (p.cable ? byKey.get(p.cable.key)!.part : (free[0] ?? { about: texts.freePort, tone: 'muted' as Tone, free: true as const }))) // prettier-ignore
      : undefined;
    return { sw, strip, area, free, used: sorted.map((x) => x.part), order };
  };
  /** Of all of them at once: the same switches look the same. */
  const putPorts = (list: ReturnType<typeof portsOf>[]) =>
    placeParts(list, PORTS, true).forEach((parts, i) => {
      const { sw, strip } = list[i]!;
      sw.front = { ...strip, parts };
    });
  putPorts(slotsOf.map((si) => portsOf(si, switchAt.get(si)!)));
  slotsOf.forEach((si) => {
    const s = switchAt.get(si)!;
    const mine = uplinks.map((_, li) => li).filter((li) => reach[li]!.includes(si));
    const taken: number[] = [];
    mine.forEach((li, k) => {
      const { key, link, plan: own } = uplinks[li]!;
      // Out of one of its ports, in the middle of them, where no server's riser would hide it.
      const at = s.front!.parts.filter((p) => p.link === key).map((p) => p.x + p.w / 2);
      const middle = at.length ? (at[0]! + at.at(-1)!) / 2 : portX(s.x, s.w, k, mine.length);
      const x =
        at
          .toSorted((a, b) => Math.abs(a - middle) - Math.abs(b - middle))
          .find((a) => [...nodePortXs, ...taken].every((o) => Math.abs(o - a) >= 5)) ??
        clear(middle, s.x + 8, s.x + s.w - 8);
      taken.push(x);
      const y = laneY(li);
      const steps = linkSteps(link);
      const carries = { traffic: linkTraffic(link, own, cephPublic), link: key };
      edges.push({
        ...carries,
        id: `sw${si}-${key}`,
        d: `M${x} ${s.y + s.h} V${y}`,
        tone: linkTone(link),
        dashed: link.bondMode === 'active-backup' && si !== bondSwitches(config, link.members)[0],
        width: link.kind === 'bond' ? 2 : 1.5,
        steps,
        joins: [s.id, `lane-${key}`],
      });
      junctions.push({ x, y, tone: linkTone(link), steps, edge: `sw${si}-${key}`, ...carries });
      laneXs[li]!.push(x);
    });
  });
  drawnNodes.forEach((n, i) =>
    cablesOfCard(cards[i]!).forEach(({ link, li, plan: own }, k) => {
      const x = n.ports[k]!.x;
      const y = laneY(li);
      const steps = linkSteps(link);
      const carries = { traffic: linkTraffic(link, own, cephPublic), link: uplinks[li]!.key };
      edges.push({
        ...carries,
        id: `${n.id}-${link.name}`,
        d: `M${x} ${n.y} V${y}`,
        tone: linkTone(link),
        width: link.kind === 'bond' ? 2 : 1.5,
        steps,
        joins: [n.id, `lane-${uplinks[li]!.key}`],
      });
      junctions.push({
        x,
        y,
        tone: linkTone(link),
        steps,
        edge: `${n.id}-${link.name}`,
        ...carries,
      });
      laneXs[li]!.push(x);
    }),
  );
  // From the router of the internet line past the switches to the servers.
  uplinks.forEach(({ key, link, plan: own }, li) => {
    if (!link.to || !internet) return;
    const b = internet;
    const y = laneY(li);
    const under = switchY + SWITCH_H + 12;
    const from = PAD + gutter + 4;
    const left = leftHosts.includes(b);
    const right = rightHosts.includes(b);
    const margin = W - PAD + 6;
    const [x, d] = left
      ? [from, `M${b.x + b.w} ${b.y + b.h - 5} H${b.x + b.w + 9} V${under} H${from} V${y}`]
      : right
        ? [b.x - 9, `M${b.x} ${b.y + b.h - 5} H${b.x - 9} V${y}`]
        : [margin, `M${b.x + b.w / 2} ${b.y + b.h} V${b.y + b.h + 4} H${margin} V${y}`];
    const steps = linkSteps(link);
    const carries = { traffic: linkTraffic(link, own, cephPublic), link: key };
    const id = `internet-${key}`;
    edges.push({ ...carries, id, d, tone: linkTone(link), width: 1.5, steps, joins: [b.id, `lane-${key}`] }); // prettier-ignore
    junctions.push({ x, y, tone: linkTone(link), steps, edge: id, ...carries });
    laneXs[li]!.push(x);
  });
  uplinks.forEach(({ key, link, plan: own }, li) => {
    const x1 = PAD + gutter - 6;
    const labelEnd = channel ? x1 - channel : undefined;
    const x2 = Math.max(x1 + 12, ...laneXs[li]!);
    lanes.push({
      id: `lane-${key}`,
      y: laneY(li),
      x1,
      ...(labelEnd !== undefined && { labelEnd }),
      x2,
      label: mixed
        ? `${networkOf(uplinks[li]!)}${wide ? speedOf(li) : ''}`
        : wide
          ? linkLabel(link)
          : link.name,
      ...details[li],
      tone: linkTone(link),
      traffic: linkTraffic(link, own, cephPublic),
      link: key,
      steps: linkSteps(link),
    });
  });

  // ---- Below the servers: mesh, replication, Ceph, SAN/NAS (straight lines only)
  const bottom = nodeY + nodeH;
  // Extra storages with paths (v1.13 item 4) get a bus each right under the servers; the
  // main storage's drawing starts below that band.
  const pathExtras = storages.filter(
    (p) => !p.main && (p.kind === 'shared-file' || p.kind === 'shared-block' || p.kind === 'ceph'),
  );
  /** Extras wired to the servers (Ceph, FC/SAS); the switched ones take the channel. */
  const busExtras = pathExtras.filter((p) => !switchedAt.has(p.id));
  /** Boxes of the switched storages, top to bottom, for their cables to the switches. */
  const switchedBoxes: { box: TopoBox; at: number[] }[] = [];
  const band = busExtras.length ? 4 + busExtras.length * 6 : 0;
  const busY = (k: number) => bottom + 6 + k * 6;
  let y = bottom + 16 + band;
  const center = (n: TopoNode) => n.x + n.w / 2;

  // Two rooms: each room's servers span; narrow, a label under them (wide draws the rooms as
  // areas).
  const siteSpans: { x: number; w: number }[] = [];
  if (twoRooms) {
    ([0, 1] as const).forEach((site) => {
      const group = nodes.filter((_, i) => slotSite(i) === site);
      if (!group.length) {
        if (emptyRoom === siteRoom(site))
          siteSpans[site] = { x: site === 0 ? areaL : areaR - EMPTY_W, w: EMPTY_W };
        return;
      }
      const x = group[0]!.x;
      const w = group.at(-1)!.x + group.at(-1)!.w - x;
      siteSpans[site] = { x, w };
      if (wide) return;
      boxes.push({
        id: `site-${site}`,
        x,
        y: bottom + 6 + band,
        w,
        h: 0,
        title: t.siteLabel(siteName(config, site), serversAt(config, site).length),
        tone: 'muted',
        steps: ['cluster'],
      });
    });
    if (!wide) y = bottom + 30 + band;
  }

  if (plan.mesh) {
    const mesh = plan.mesh;
    const np = mesh.ports.length;
    const drawnAt = (node: number) => drawnNodes.find((n) => n.id === `node${node}`);
    const pairs = mesh.cabling.filter((c) => drawnAt(c.a.node) && drawnAt(c.b.node));
    pairs.forEach((c, i) => {
      const a = drawnAt(c.a.node)!;
      const b = drawnAt(c.b.node)!;
      const ax = portX(a.x, a.w, mesh.peers[c.a.node - 1]!.indexOf(c.b.node), np);
      const bx = portX(b.x, b.w, mesh.peers[c.b.node - 1]!.indexOf(c.a.node), np);
      const ty = bottom + band + 14 + i * 10;
      edges.push({
        id: `mesh-${mesh.cabling.indexOf(c)}`,
        link: 'mesh',
        d: `M${ax} ${bottom} V${ty} H${bx} V${bottom}`,
        tone: meshTone,
        width: 2,
        steps: ['storage', 'network'],
        joins: [a.id, b.id, 'mesh-label'],
      });
    });
    y = bottom + band + 14 + Math.max(1, pairs.length) * 10 + 8;
    boxes.push({
      id: 'mesh-label',
      x: PAD,
      y,
      w: W - 2 * PAD,
      h: 0,
      title: t.meshLabel(MESSAGES[locale].common.labels.meshMode[mesh.mode]),
      tone: meshTone,
      steps: ['storage', 'network'],
    });
    y += 20;
  }

  if (storage.primary === 'zfs-replication' && d.isCluster && zfsReplication(config) === 'yes') {
    const a = drawnNodes[0]!;
    // Within a group there is nothing to draw a line between.
    const others = grouped ? 1 : drawnNodes.length;
    for (let i = 1; i < others; i++) {
      const b = drawnNodes[i]!;
      const ax = center(a) + 12 + (i - 1) * 8;
      const bx = center(b) - 12;
      const ty = y + i * 10;
      edges.push({
        id: `repl-${i}`,
        d: `M${ax} ${bottom} V${ty} H${bx} V${bottom}`,
        tone: 'storage',
        dashed: true,
        steps: ['storage'],
        joins: [a.id, b.id, 'repl-label'],
      });
    }
    y += others * 10 + 6;
    boxes.push({
      id: 'repl-label',
      x: PAD,
      y,
      w: W - 2 * PAD,
      h: 0,
      title: t.replicationLabel,
      tone: 'storage',
      steps: ['storage'],
    });
    y += 20;
  }

  const span = () => {
    const l = nodes[0]!;
    const r = nodes.at(-1)!;
    return { x: l.x, w: r.x + r.w - l.x };
  };
  /** Under the servers of a room (two rooms), else under all of them. */
  const roomSpan = (room: 'a' | 'b') => siteSpans[roomSite(room)] ?? span();

  // ---- Pools beside Proxmox VE: a box each under its server; of a group of servers a line of text.
  const drawPools = () => {
    if (pools.length === 0) return;
    if (grouped) {
      for (const name of new Set(pools.map((p) => p.name))) {
        const on = pools.filter((p) => p.name === name);
        const hosts = on.map((p) => allHosts.find((h) => h.index === p.node)!.hostname).join(', ');
        boxes.push({
          ...{ id: on[0]!.id, x: PAD, y, w: W - 2 * PAD, h: 0 },
          ...{ title: t.poolOn(name, t.poolKind[on[0]!.kind as 'zfs'], hosts), tone: 'muted' },
          steps: ['storage'],
          disks: on.map((p) => `disk:${p.node}:${p.name}`),
        });
        y += 20;
      }
      return;
    }
    let deepest = 0;
    for (const n of nodes) {
      const mine = pools.filter((p) => p.node === n.servers[0]);
      mine.forEach((p, k) => {
        const percent = p.share === null ? '' : `${Math.round(p.share * 100)} %`;
        const size = p.set.length > 0 ? `${p.set.length} × ${num(formatTb(p.set.at(-1)!.sizeTb))}` : ''; // prettier-ignore
        const layout = p.layout && p.layout !== 'single' ? t.poolLayout[p.layout] : '';
        const room = Math.floor((n.w - 12) / 4.8);
        const sub = [[size, layout, percent], [layout, percent], [percent]]
          .map((x) => x.filter(Boolean).join(' · '))
          .find((x) => x.length <= room);
        boxes.push({
          ...{ id: p.id, x: n.x, y: y + k * (POOL_H + POOL_GAP), w: n.w, h: POOL_H },
          ...{ title: p.name, ...(sub && { sub }), tone: 'storage', steps: ['storage'] },
          disks: [`disk:${p.node}:${p.name}`],
          ...(p.share !== null && {
            fill: {
              ...{ share: Math.min(1, p.share), percent: Math.round(p.share * 100) },
              ...{
                limit: fullAt(p.kind),
                text: texts.used(Math.round(p.share * 100)),
              },
            },
          }),
        });
      });
      deepest = Math.max(deepest, mine.length);
    }
    y += deepest * (POOL_H + POOL_GAP) + 6;
  };
  // Right under the servers, unless lines run from there to what stands below.
  const poolsFirst = pathExtras.length === 0 && ['local', 'zfs-replication'].includes(storage.primary) && !(storage.primary === 'zfs-replication' && d.isCluster); // prettier-ignore
  if (poolsFirst && pools.length > 0) {
    y -= 8;
    drawPools();
  }

  /** How full a storage is, as read, else with the data planned for it. */
  const fillOf = (id: string, planned: number | null, limit?: number): Fill | null => {
    const used = looks?.fills[id];
    const share = used ?? planned;
    if (share === null || !Number.isFinite(share)) return null;
    const percent = Math.round(share * 100);
    return {
      share: Math.min(1, Math.max(0, share)),
      percent,
      ...(limit !== undefined && limit < 1 && { limit }),
      ...(used === undefined && { planned: true }),
      text: used === undefined ? texts.planned(percent) : texts.used(percent),
    };
  };
  /** The Ceph box: the OSDs of each server in a cell under it, then the pool. */
  const cephBox = (at: number, title?: string): TopoBox => {
    const cap = cephCapacity(config);
    const fill = fillOf('ceph', cap.plannedFill, cap.usableTb > 0 ? cap.recommendedTb / cap.usableTb : undefined); // prettier-ignore
    const { x, w } = span();
    const cells: TopoCell[] = nodes.map((n) => {
      const each = n.servers.map((node) => {
        const layout = osdLayout(config, node);
        return t.osdCell(n.title, layout.osdsPerNode, num(formatTb(layout.osdSizeTb)));
      });
      const osds = n.servers.reduce((sum, node) => sum + osdLayout(config, node).osdsPerNode, 0);
      return {
        x: n.x + 6,
        w: n.w - 12,
        text: new Set(each).size > 1 ? t.osdSum(osds) : grouped ? t.facts.each(each[0]!) : each[0]!,
      };
    });
    return {
      id: 'ceph',
      x,
      y: at,
      w,
      h: CEPH_H + (fill ? CEPH_BAR : 0),
      cells,
      ...(fill && { fill }),
      title: title ?? t.cephTitle(d.nodeCount, cephMonitors(config).length),
      sub: t.cephSub(cap.osdCount, num(formatTb(cap.usableTb)), cap.size, cap.minSize),
      tone: 'ceph',
      dashed: d.nodeCount < 3,
      steps: ['storage'],
    };
  };
  if (storage.primary === 'ceph') {
    const ceph = cephBox(y);
    boxes.push(ceph);
    // With a mesh the cabling already shows the Ceph network; skip the OSD drop lines.
    if (!plan.mesh)
      drawnNodes.forEach((n) =>
        edges.push({
          id: `${n.id}-osd`,
          d: `M${center(n)} ${bottom} V${y}`,
          tone: 'ceph',
          width: 1.5,
          steps: ['storage'],
          joins: [n.id, 'ceph'],
        }),
      );
    y += ceph.h + 14;
  }

  if (isMetro(storage)) {
    // Two mirrored arrays: every server reaches both through one bus; the mirror link joins
    // them, the witness sits below at a third site.
    const { x, w } = span();
    const gap = 48;
    const bw = (w - gap) / 2;
    // With two sites each array stands under its own site's servers.
    const sideX = siteSpans.length === 2 ? siteSpans.map((s) => s.x) : [x, x + bw + gap];
    const sideW = siteSpans.length === 2 ? siteSpans.map((s) => s.w) : [bw, bw];
    const bus = y + 14;
    const by = bus + 22;
    const m = storage.sanMirror;
    const names = METRO_NAMES[m.vendor];
    (['a', 'b'] as const).forEach((side, i) => {
      const bx = sideX[i]!;
      const bw = sideW[i]!;
      boxes.push({
        id: `san-${side}`,
        x: bx,
        y: by,
        w: bw,
        h: 40,
        ...named(
          `san-${mainId}${side.toUpperCase()}`,
          t.sanMetroTitle(side.toUpperCase()),
          t.sanSub(sanLabel(storage), storage.multipathPaths),
        ),
        tone: 'storage',
        steps: ['storage'],
      });
      edges.push({
        id: `san-bus-${side}`,
        d: `M${bx + bw / 2} ${bus} V${by}`,
        tone: 'storage',
        width: 1.5,
        steps: ['storage'],
        joins: [`san-${side}`],
      });
    });
    const first = center(drawnNodes[0]!);
    const last = center(drawnNodes.at(-1)!);
    edges.push({
      id: 'san-bus',
      d: `M${Math.min(first, sideX[0]! + sideW[0]! / 2)} ${bus} H${Math.max(last, sideX[1]! + sideW[1]! / 2)}`,
      tone: 'storage',
      width: 1.5,
      steps: ['storage'],
      joins: ['san-a', 'san-b'],
    });
    drawnNodes.forEach((n) =>
      edges.push({
        id: `${n.id}-san`,
        d: `M${center(n)} ${bottom} V${bus}`,
        tone: 'storage',
        width: 1.5,
        steps: ['storage'],
        joins: [n.id, 'san-a', 'san-b'],
      }),
    );
    const aEnd = sideX[0]! + sideW[0]!;
    const mid = (aEnd + sideX[1]!) / 2;
    edges.push({
      id: 'san-mirror',
      d: `M${aEnd} ${by + 20} H${sideX[1]!}`,
      tone: 'storage',
      width: 3,
      steps: ['storage'],
      // Between two sites the gap is narrow: the name goes above the arrays.
      label: {
        at: { x: mid, y: siteSpans.length === 2 ? by - 5 : by + 14 },
        text: names?.short ?? t.sanMirror,
      },
      joins: ['san-a', 'san-b'],
    });
    y = by + 40 + 14;
    if (m.witness) {
      const ww = Math.min(220, w / 2);
      boxes.push({
        id: 'san-witness',
        x: mid - ww / 2,
        y: y + 8,
        w: ww,
        h: 34,
        ...named('witness', names?.witness ?? t.sanWitness, t.sanWitnessSub),
        tone: 'witness',
        dashed: true,
        steps: ['storage'],
      });
      edges.push({
        id: 'san-witness-link',
        d: `M${mid} ${by + 20} V${y + 8}`,
        tone: 'witness',
        dashed: true,
        width: 1,
        steps: ['storage'],
        joins: ['san-witness', 'san-a', 'san-b'],
      });
      y += 8 + 34 + 14;
    }
  } else if (storage.primary === 'shared-block' || storage.primary === 'shared-file') {
    const block = storage.primary === 'shared-block';
    const { x, w } = roomSpan(storageRoom(config));
    const by = y + 22;
    boxes.push({
      id: 'shared-storage',
      x,
      y: by,
      w,
      h: 40,
      ...named(
        `${block ? 'san' : 'nas'}-${mainId}`,
        block ? 'SAN' : 'NAS',
        block
          ? t.sanSub(sanLabel(storage), storage.multipathPaths)
          : t.nasSub(storage.sharedFileProtocol.toUpperCase()),
      ),
      tone: 'storage',
      steps: ['storage'],
    });
    const paths = block ? Math.min(storage.multipathPaths, 2) : 1;
    const main = storages.find((p) => p.main);
    const at = main && switchedAt.get(main.id);
    if (at) switchedBoxes.push({ box: boxes.at(-1)!, at });
    else {
      // Under one room's servers only: the others reach it along a bus per path.
      const all = w >= span().w;
      drawnNodes.forEach((n) => {
        for (let p = 0; p < paths; p++) {
          const px = center(n) + (p - (paths - 1) / 2) * 10;
          edges.push({
            id: `${n.id}-san-${p}`,
            d: `M${px} ${bottom} V${all ? by : y + 6 + p * 6}`,
            tone: 'storage',
            width: 1.5,
            steps: ['storage'],
            joins: [n.id, 'shared-storage'],
          });
        }
      });
      if (!all)
        for (let p = 0; p < paths; p++) {
          const off = (p - (paths - 1) / 2) * 10;
          const busY = y + 6 + p * 6;
          const xs = [...drawnNodes.map((n) => center(n) + off), x + w / 2 + off];
          edges.push({
            id: `shared-bus-${p}`,
            d: `M${Math.min(...xs)} ${busY} H${Math.max(...xs)} M${x + w / 2 + off} ${busY} V${by}`,
            tone: 'storage',
            width: 1.5,
            steps: ['storage'],
            joins: ['shared-storage'],
          });
        }
    }
    y = by + 40 + 14;
  }

  if (storage.primary === 'zfs-replication' && !d.isCluster) {
    boxes.push({
      id: 'local-label',
      // Right of the cable channel, which would run through the text.
      x: channel ? PAD + gutter : PAD,
      y,
      w: channel ? W - 2 * PAD - gutter : W - 2 * PAD,
      h: 0,
      title: t.localLabel,
      tone: 'muted',
      steps: ['storage'],
    });
    y += 20;
  }

  // ---- Extra storages (v1.13 item 4): a bus each under the servers, a trunk down the margin
  // left of them, and a box below everything else, so no path crosses another storage's box.
  const ex = MESSAGES[locale].storage.step.extra;
  if (drawnNodes.length > 0) {
    const left = drawnNodes[0]!.x;
    pathExtras.forEach((p) => {
      const tone: Tone = p.kind === 'ceph' ? 'ceph' : 'storage';
      const k = busExtras.indexOf(p);
      const by = busY(k);
      const tx = left - 10 - k * 7;
      const dropX = (n: TopoNode) => n.x + 8 + k * 6;
      const holds = p.content.map((c) => ex.contents[c]).join(', ');
      const at = y + 8;
      const box: TopoBox =
        p.kind === 'ceph'
          ? cephBox(at, t.extraCephTitle(p.id, d.nodeCount))
          : {
              id: `extra-${p.index}`,
              ...roomSpan(extraRoom(config, p.index!)),
              y: at,
              h: 40,
              ...named(
                `${p.kind === 'shared-file' ? 'nas' : 'san'}-${p.id}`,
                t.extraTitle(ex.kinds[p.kind as 'shared-file' | 'shared-block'], p.id),
                `${
                  p.kind === 'shared-block'
                    ? t.sanSub(
                        sanLabel({
                          sharedBlockProtocol: p.blockProtocol,
                          sanPortSpeed: p.sanPortSpeed,
                        }),
                        p.paths,
                      )
                    : t.nasSub(p.fileProtocol === 'nfs' ? 'NFS' : 'SMB')
                } · ${holds}`,
              ),
              tone,
              steps: ['storage'],
            };
      boxes.push(box);
      if (k < 0) {
        switchedBoxes.push({ box, at: switchedAt.get(p.id) ?? [] });
        y = box.y + box.h + 6;
        return;
      }
      const carries = { traffic: [tone as Traffic] };
      for (const n of drawnNodes)
        edges.push({
          ...carries,
          id: `${n.id}-extra-${p.index}`,
          d: `M${dropX(n)} ${bottom} V${by}`,
          tone,
          width: 1.25,
          steps: ['storage'],
          joins: [n.id, box.id],
        });
      edges.push({
        ...carries,
        id: `extra-${p.index}-bus`,
        d: `M${tx} ${by} H${dropX(drawnNodes.at(-1)!)}`,
        tone,
        width: 1.25,
        steps: ['storage'],
        joins: [box.id],
      });
      edges.push({
        ...carries,
        id: `extra-${p.index}-trunk`,
        d: `M${tx} ${by} V${box.y + 20} H${box.x}`,
        tone,
        width: 1.25,
        steps: ['storage'],
        joins: [box.id],
      });
      y = box.y + box.h + 6;
    });
    if (pathExtras.length) y += 8;
  }
  for (const p of storages.filter(isLocal)) {
    boxes.push({
      id: p.main ? 'local-label' : `extra-${p.index}`,
      x: PAD,
      y,
      w: W - 2 * PAD,
      h: 0,
      title: t.extraLocal(
        p.id,
        ex.kinds[p.kind],
        p.content.map((c) => ex.contents[c]).join(', '),
        storageHosts(config, p),
      ),
      tone: 'muted',
      steps: ['storage'],
    });
    y += 20;
  }

  if (!poolsFirst) drawPools();

  // Cables of the switched storages: out of the box's left side, up the channel, along under
  // the switches and up into one. The outer a cable runs, the higher it turns and the further
  // left it enters, so none crosses another of them.
  if (cableCount) {
    const x1 = PAD + gutter - 6;
    const cables = switchedBoxes.flatMap(({ box, at }) => at.map((si, i) => ({ box, at, si, i })));
    const entryRank = cables.map(
      (cable, c) => cables.slice(c + 1).filter((o) => o.si === cable.si).length,
    );
    cables.forEach(({ box, at, si, i }, c) => {
      const sw = switchAt.get(si)!;
      const x = x1 - 4 - c * 5;
      const from = box.y + box.h / 2 - ((at.length - 1) * 8) / 2 + i * 8;
      const entry = sw.x + 5 + entryRank[c]! * 4;
      edges.push({
        id: `sw${si}-storage-${box.id}`,
        d: `M${box.x} ${from} H${x} V${cableLevel(c)} H${entry} V${sw.y + sw.h}`,
        tone: 'storage',
        traffic: ['storage'],
        width: 1.25,
        steps: ['storage'],
        joins: [sw.id, box.id],
      });
    });
  }

  // ---- The switch for remote maintenance only: under everything, as it carries none of the networks above. A cable
  // to each device would hide them, so it says what hangs on it.
  const oob = oobPlan(config, locale);
  const oobBox: TopoBox | null = onlyForMaintenance(config)
    ? {
        ...{ id: 'oob', x: PAD, y: 0, w: W - 2 * PAD, h: SWITCH_H },
        ...named(
          'oob',
          t.switchTitleRedundant(letterOf(config, THIRD_SWITCH)),
          t.oob.sub([...new Set(oob.ports.filter((p) => p.cabled).map((p) => p.device))].join(', ')), // prettier-ignore
        ),
        ...{ tone: 'management', traffic: ['management'], steps: ['network'] },
      }
    : null;
  /** The room of the maintenance switch, when two are drawn: it stands in it, under the rest. */
  const oobRoom = wide && twoRooms && splitX !== undefined ? config.rooms.oob : null;
  const putOob = () => {
    if (!oobBox) return;
    const parts = [...nodes, ...boxes, ...rooms];
    if (oobRoom && splitX !== undefined) {
      oobBox.x = oobRoom === 'a' ? PAD : splitX + 4 + ROOM_PAD;
      oobBox.w = (oobRoom === 'a' ? splitX - 4 - ROOM_PAD : W - PAD) - oobBox.x;
    }
    oobBox.y = Math.max(...parts.map((b) => b.y + (b.h || 14))) + 14;
    putPorts([portsOf(THIRD_SWITCH, oobBox)]);
    boxes.push(oobBox);
  };
  // In its room; where there are two and none is drawn as an area, below both.
  if (!twoRooms || oobRoom) putOob();

  // ---- Rooms as areas (wide): A, or A and B split between their servers, from the frame
  // top down to the last part standing in them. The metro witness stands outside, below.
  if (wide) {
    const banded = new Set(bandGroups.flatMap((g) => g.boxes));
    const inRooms = [...nodes, ...boxes.filter((b) => !banded.has(b) && b.id !== 'san-witness')];
    const roomBottom = Math.max(...inRooms.map((b) => b.y + (b.h || 14))) + ROOM_PAD;
    const h = roomBottom - roomTop;
    const left = PAD - ROOM_PAD;
    const right = W - PAD + ROOM_PAD;
    const racks = rackPlan(config, locale)?.racks ?? [];
    const label = (site: 0 | 1) => {
      const count = serversAt(config, site).length;
      const here = racks.filter((r) => r.room === siteRoom(site)).map((r) => r.name);
      const ups = upsRooms(config).find((r) => r.room === siteRoom(site))?.units ?? [];
      const va = ups.reduce((sum, u) => sum + (u.va ?? 0), 0);
      return [
        count
          ? t.siteLabel(siteName(config, site), count)
          : t.failure.site.name(siteName(config, site)),
        ...(here.length > 0 ? [here.join(', ')] : []),
        ...(ups.length > 0 ? [t.ups(ups.length, va > 0 ? num(String(va)) : '')] : []),
      ].join(' · ');
    };
    if (twoRooms && splitX !== undefined)
      rooms.push(
        { id: 'room-a', x: left, y: roomTop, w: splitX - 4 - left, h, label: label(0) },
        { id: 'room-b', x: splitX + 4, y: roomTop, w: right - splitX - 4, h, label: label(1) },
      );
    else
      rooms.push({
        id: `room-${soleRoom}`,
        x: left,
        y: roomTop,
        w: right - left,
        h,
        label: label(roomSite(soleRoom)),
      });
  }

  if (twoRooms && !oobRoom) putOob();

  const sideBottom = Math.max(0, ...boxes.map((b) => b.y + b.h), ...rooms.map((r) => r.y + r.h));
  const height = Math.max(y + 8, bottom + 24, sideBottom + 12);

  // The legend lists (and filters by) only the traffic something in the drawing carries.
  const used = new Set<Traffic>(
    [...lanes, ...edges, ...boxes, ...nodes.flatMap((n) => n.rows)].flatMap(trafficOf),
  );

  // ---- Simulated failure: mark what it cuts off
  // The narrow layout's lane labels have room for "1/2" only.
  const degradedDetail = (left: number, total: number) =>
    wide ? t.failure.laneDegraded(left, total) : `${left}/${total}`;
  // Only a scenario this plan has (a stale one, e.g. Switch B after going single, is ignored).
  const failure =
    failureScenario && scenarioFits(config, plan, failureScenario)
      ? simulateReal(config, plan, real, failureScenario, locale)
      : undefined;
  const sc = failure?.scenario;
  // The switches the failure takes down: the one simulated, or those in the failed room.
  const failedRoom = sc?.kind === 'site' ? siteRoom(sc.site) : null;
  const downSwitches =
    sc?.kind === 'switch'
      ? [sc.index]
      : failedRoom
        ? slotsOf.filter((i) => switchRoom(config, i) === failedRoom)
        : [];
  if (failure && downSwitches.length) {
    const all = downSwitches.length === switches.length;
    for (const f of downSwitches)
      Object.assign(switchAt.get(f)!, { failed: true, sub: t.failure.failedSub });
    const cut = new Set<string>(
      isl.filter(({ pair }) => pair.some((i) => downSwitches.includes(i))).map((x) => x.id),
    );
    for (const l of hostLinks) if (downSwitches.includes(l.target)) cut.add(l.id);
    const down = (link?: string) => link !== undefined && (all || failure.links[link] === 'down');
    for (const e of edges)
      if (cut.has(e.id) || downSwitches.some((f) => e.id.startsWith(`sw${f}-`)) || down(e.link))
        e.failed = true;
    // On single servers a cable goes elsewhere, or is a port of their own: each riser by itself.
    for (const n of nodes) {
      const gone = (name: string) =>
        n.servers.every((i) => {
          const mine = planForNode(config, i, plan).links.find((l) => l.name === name);
          // One without a cable is no way that is left.
          const cabled = mine?.members.filter((m) => !isWithoutCable(config, i, m.ref)) ?? [];
          return cabled.length > 0 && cabled.every((m) => portLost(failure.lost, i, m.slot));
        });
      for (const e of edges)
        if (e.link && e.id.startsWith(`${n.id}-`) && e.joins.includes(`lane-${e.link}`))
          e.failed = gone(e.id.slice(n.id.length + 1));
    }
    const riser = (id: string) => edges.find((e) => e.id === id);
    for (const j of junctions) if (riser(j.edge)?.failed ?? down(j.link)) j.failed = true;
    // A host on these switches only (the QDevice, the backup server) is out of reach: red
    // too, and so is the offsite copy the backup server feeds (all backup hosts share one
    // switch): no new copies reach it.
    for (const b of boxes) {
      // Its cables straight to the servers go on: what is on them keeps the internet.
      if (b === internet && direct.length > 0) {
        for (const e of edges) if (e.id === `${b.id}-link` || e.id.startsWith(`${b.id}-link-`)) e.failed = true; // prettier-ignore
        b.sub = x.onlyStraight;
        continue;
      }
      // Out of reach only when every link it has is down (a second NIC keeps it on).
      const own = edges.filter((e) => e.id === `${b.id}-link` || e.id.startsWith(`${b.id}-link-`));
      if (!own.length || !own.every((e) => e.failed)) continue;
      // Where there is none, none is out of reach.
      if (b === witness && !d.hasQDevice) continue;
      Object.assign(b, { failed: true, sub: t.failure.unreachableSub });
      if (!backups.includes(b)) continue;
      for (const e of edges) if (e.id === 'offsite-sync') e.failed = true;
      if (offsite) Object.assign(offsite, { failed: true, sub: t.failure.syncStoppedSub });
    }
    for (const lane of lanes) {
      const link = uplinks.find((l) => l.key === lane.link)?.link;
      if (!link) continue;
      if (down(link.name)) {
        lane.failed = true;
        lane.detail = t.failure.laneDown;
      } else if (failure.links[link.name] === 'degraded')
        lane.detail = degradedDetail(failure.left[link.name]!, link.members.length);
    }
  }
  // A room failure takes the hosts standing in it, and the offsite copy they feed.
  if (failure && failedRoom) {
    for (const b of hosts) {
      // Of two firewalls the other one goes on.
      if (b === routerBox && pair) {
        // One of the two stands in the room that is gone.
        if (routerRooms(config).includes(failedRoom)) b.sub = x.oneLeft;
        continue;
      }
      if (placeOf(b) !== failedRoom) continue;
      Object.assign(b, { failed: true, sub: t.failure.failedNode });
      for (const e of edges)
        if (e.id === `${b.id}-link` || e.id.startsWith(`${b.id}-link-`)) e.failed = true;
      if (!backups.includes(b)) continue;
      for (const e of edges) if (e.id === 'offsite-sync') e.failed = true;
      if (offsite && !offsite.failed)
        Object.assign(offsite, { failed: true, sub: t.failure.syncStoppedSub });
    }
    for (const r of rooms) if (r.id === `room-${failedRoom}`) r.failed = true;
    if (oobBox && config.rooms.oob === failedRoom)
      Object.assign(oobBox, { failed: true, sub: t.failure.failedNode });
  }
  if (sc?.kind === 'router' && routerBox) {
    const [first, ...others] = edges.filter((e) => e.id.startsWith('router-link'));
    if (pair) {
      routerBox.sub = x.oneLeft;
      if (first && others.length > 0) first.failed = true;
    } else {
      Object.assign(routerBox, { failed: true, sub: x.failed });
      if (first) first.failed = true;
      // The cables that go from it to the servers have nothing at the other end any more.
      if (isInternet) {
        const links = new Set(direct.map((l) => l.key));
        for (const e of edges) if (e.id.startsWith('internet-')) e.failed = true;
        for (const j of junctions) if (j.edge.startsWith('internet-')) j.failed = true;
        for (const l of lanes) if (l.link && links.has(l.link)) Object.assign(l, { failed: true, detail: t.failure.laneDown }); // prettier-ignore
      }
    }
  }
  if (sc?.kind === 'peer') {
    const gone = isl.find((l) => l.pair.every((i) => sc.pair.includes(i)));
    const line = edges.find((e) => e.id === gone?.id);
    if (
      line &&
      linkedPairs(config).some((x) => x.cables === 1 && x.pair.every((i) => sc.pair.includes(i)))
    )
      // prettier-ignore
      Object.assign(line, { failed: true });
  }
  // Everything else the failure takes down (lostParts): servers, ports, storage, paths.
  if (failure) {
    const lost = failure.lost;
    const cut = new Map(lost.cutOff.map((c) => [c.node, c.why]));
    const bondCable = sc?.kind === 'bond-cable' ? sc : null;
    /** On this very server: somebody may have put its cables into other switches than those of the rest. */
    const linkDown = (node: number, name: string): boolean => {
      const link = sc?.kind === 'switch' && uplinksOf(planForNode(config, node, plan)).find((l) => l.name === name); // prettier-ignore
      if (!link) return lost.links.includes(name);
      const cabled = link.members.filter((m) => !isWithoutCable(config, node, m.ref));
      return cabled.length > 0 && cabled.every((m) => portLost(lost, node, m.slot));
    };
    for (const n of nodes) {
      // A group is lost only with all of its servers; else their tiles show it.
      const all = (list: readonly number[]) => n.servers.every((x) => list.includes(x));
      const down = all(lost.servers);
      const why = n.servers.every((x) => cut.has(x)) ? cut.get(n.servers[0]!) : undefined;
      for (const tile of n.tiles ?? []) {
        const reason = lost.servers.includes(tile.node)
          ? t.failure.failedNode
          : cut.get(tile.node) === 'network'
            ? t.failure.cutOffNode
            : cut.has(tile.node)
              ? t.failure.noQuorumNode
              : null;
        if (reason) Object.assign(tile, { failed: true, sub: reason });
      }
      if (down) Object.assign(n, { failed: true, sub: t.failure.failedNode });
      else if (why)
        Object.assign(n, {
          failed: true,
          sub: why === 'network' ? t.failure.cutOffNode : t.failure.noQuorumNode,
        });
      for (const p of [...n.ports, ...n.rows])
        if (
          down ||
          (p.link !== undefined && n.servers.every((x) => linkDown(x, p.link!))) ||
          (bondCable && !grouped && n.servers[0] === bondCable.node && bondCable.link === p.link)
        )
          p.failed = true;
      const pathLost = down || all(lost.storagePaths);
      for (const e of edges) {
        if (!e.id.startsWith(`${n.id}-`)) continue;
        const rest = e.id.slice(n.id.length + 1);
        const storagePath = rest === 'osd' || rest === 'san' || /^san-\d+$/.test(rest);
        const extra = /^extra-(\d+)$/.exec(rest);
        const extraId = extra && storages.find((p) => p.index === Number(extra[1]))?.id;
        const extraLost =
          extraId !== undefined && extraId !== null && all(lost.extraPaths[extraId] ?? []);
        if (down || (storagePath && pathLost) || extraLost) e.failed = true;
      }
    }
    for (const e of edges) {
      const mesh = /^mesh-(\d+)$/.exec(e.id);
      if (mesh && lost.meshCables.includes(Number(mesh[1]))) e.failed = true;
      const repl = /^repl-(\d+)$/.exec(e.id);
      if (repl && (lost.servers.includes(1) || lost.servers.includes(Number(repl[1]) + 1)))
        e.failed = true;
    }
    const gone = new Set(lost.storage);
    const box = (id: string) => boxes.find((b) => b.id === id);
    const ceph = box('ceph');
    if (ceph) {
      if (gone.has('ceph')) ceph.failed = true;
      for (const o of lost.osds) {
        const i = nodes.findIndex((n) => n.servers.includes(o.node));
        const cell = ceph.cells?.[i];
        if (!cell) continue;
        const { servers, tiles } = nodes[i]!;
        // Of a group: its one lost disk by name, or the group when all of them are lost.
        if (tiles && sc?.kind === 'disk') {
          const host = tiles.find((x) => x.node === o.node)!.title;
          Object.assign(cell, { failed: true, text: t.osdCellLost(host) });
        } else if (servers.every((x) => lost.osds.some((y) => y.node === x))) cell.failed = true;
      }
    }
    /** A storage's own cables to the switches go with it. */
    const cablesOf = (id: string) => {
      for (const e of edges)
        if (/^sw\d+-storage-/.test(e.id) && e.id.endsWith(`-storage-${id}`)) e.failed = true;
    };
    const shared = box('shared-storage');
    if (shared && gone.has('shared')) {
      shared.failed = true;
      cablesOf('shared-storage');
      for (const e of edges) if (e.id.startsWith('shared-bus-')) e.failed = true;
    }
    for (const side of ['a', 'b'] as const) {
      const array = box(`san-${side}`);
      if (!array || !gone.has(`san-${side}`)) continue;
      array.failed = true;
      for (const e of edges)
        if (e.id === `san-bus-${side}` || e.id === 'san-mirror') e.failed = true;
    }
    if (gone.has('san-a') && gone.has('san-b'))
      for (const e of edges) if (e.id === 'san-bus') e.failed = true;
    // Extra storages (v1.13 item 5): an extra Ceph is drawn in the box `ceph`.
    for (const p of pathExtras) {
      const stopped = gone.has(p.kind === 'ceph' ? 'ceph' : `extra-${p.index!}`);
      if (!stopped) continue;
      const own = box(`extra-${p.index!}`);
      if (own) own.failed = true;
      cablesOf(`extra-${p.index!}`);
      for (const e of edges)
        if (e.id === `extra-${p.index!}-bus` || e.id === `extra-${p.index!}-trunk`) e.failed = true;
    }
    // Local ones go with the servers they are on.
    for (const p of storages.filter(isLocal))
      if (storageNodes(config, p).every((n) => lost.servers.includes(n))) {
        const own = box(p.main ? 'local-label' : `extra-${p.index}`);
        if (own) own.failed = true;
      }
    // A storage cut off by a switch failure (on one switch only) is out of reach, not broken.
    if (sc?.kind === 'switch')
      for (const b of boxes)
        if (b.failed && (b.id === 'shared-storage' || /^extra-\d+$/.test(b.id)))
          b.sub = t.failure.unreachableSub;
    for (const site of lost.sites) {
      const label = box(`site-${site}`);
      if (label) Object.assign(label, { failed: true, tone: 'danger' });
    }
  }
  if (sc?.kind === 'bond-cable') {
    const n =
      nodes.find((x) => x.id === `node${sc.node}`) ??
      nodes.flatMap((x) => x.tiles ?? []).find((x) => x.node === sc.node);
    const link = uplinks.find((l) => l.key === sc.link)?.link;
    const lane = lanes.find((l) => l.link === sc.link);
    if (n && link && lane) {
      const left = degradedDetail(link.members.length - 1, link.members.length);
      lane.detail = wide ? `${n.title}: ${left}` : left;
      lane.detail2 = undefined;
    }
  }

  if (failure) {
    const { lost } = failure;
    const cable = sc?.kind === 'bond-cable' ? sc : null;
    for (const sw of [...switches, ...(oobBox ? [oobBox] : [])])
      for (const p of sw.front?.parts ?? []) {
        const o = p.owner;
        p.failed =
          !!sw.failed ||
          (o?.node !== undefined && lost.servers.includes(o.node)) ||
          // Without power in its room, a server's remote maintenance is gone too.
          (sc?.kind === 'site' && o?.behind !== undefined && lost.servers.includes(o.behind)) ||
          (p.link !== undefined &&
            (failure.links[p.link] === 'down' || lost.links.includes(p.link))) ||
          // What its networks do not reach can still be maintained; a switch that is down cannot.
          (o?.device !== undefined &&
            (!o.care || /^switch\d$/.test(o.device)) &&
            !!boxes.find((b) => b.id === o.device)?.failed) ||
          (cable !== null && o?.node === cable.node && p.link === cable.link && o.member === 0);
      }
    const disksDown = (node: number, parts: readonly FrontPart[]) => {
      if (lost.servers.includes(node)) for (const p of parts) p.failed = !p.free;
      const osds = lost.osds.find((o) => o.node === node);
      const one = sc?.kind === 'disk' && sc.node === node;
      if (!osds && !one) return;
      const mine = parts.filter((p) => !p.free && (osds ? p.tone === 'ceph' : sc?.kind === 'disk' && sc.zfs ? p.tone === 'storage' : p.tone === 'muted')); // prettier-ignore
      for (const p of osds?.all ? mine : mine.slice(0, 1)) p.failed = true;
    };
    for (const b of boxes)
      if (pools.some((p) => p.id === b.id && b.h > 0 && lost.servers.includes(p.node)))
        b.failed = true;
    for (const n of nodes) {
      if (n.front) disksDown(n.servers[0]!, n.front.parts);
      for (const tile of n.tiles ?? []) disksDown(tile.node, tile.disks);
    }
  }
  // ---- What belongs together, for the pointer: the disks of a storage, the networks of a device
  for (const p of storages) {
    const ids = p.kind === 'ceph' ? ['ceph'] : p.main ? ['shared-storage', 'san-a', 'san-b', 'repl-label', 'local-label'] : [`extra-${p.index}`]; // prettier-ignore
    const local = isLocal(p) || p.kind === 'zfs-replication';
    const onBoot = local && storageDetails(config, p).place !== 'own';
    const of = local || p.kind === 'ceph' ? storageNodes(config, p).map((n) => `disk:${n}:${onBoot ? 'boot' : p.id}`) : []; // prettier-ignore
    for (const b of boxes) if (ids.includes(b.id) && of.length > 0) b.disks = of;
  }
  /** The lanes with one of these networks. */
  const lanesWith = (...roles: TrafficRole[]) =>
    uplinks
      .filter((l) =>
        l.plan.assignments.some((a) => a.link === l.link.name && roles.includes(a.role)),
      )
      .map((l) => `lane-${l.key}`);
  const uses = (id: string, lanes: string[], ...as: Traffic[]) => {
    const b = boxes.find((x) => x.id === id);
    if (b && lanes.length > 0) b.uses = { lanes, as };
  };
  uses('ceph', lanesWith('cephPublic', 'cephCluster'), 'ceph');
  uses('repl-label', lanesWith('migration'), 'storage');
  for (const { box } of switchedBoxes) uses(box.id, lanesWith('storage', 'storage2'), 'storage');
  uses('qdevice', lanesWith('management'), 'management');
  uses('pdm', lanesWith('management'), 'management');
  if (config.manager?.place !== 'own') uses('pdm', [], 'management');
  // Without a network of their own, the backups leave the servers over that of the management.
  const ways = lanesWith('backup');
  for (const id of ['pbs', 'veeam'])
    uses(id, ways.length > 0 ? ways : lanesWith('management'), 'management');
  uses('router', uplinks.filter((l) => linkTraffic(l.link, l.plan, cephPublic).some((x) => passes.includes(x))).map((l) => `lane-${l.key}`), ...passes); // prettier-ignore

  // ---- What the boxes look like, once their texts are final
  for (const b of boxes) {
    if (b.h === 0) continue;
    const p =
      b.id === 'shared-storage' || b.id === 'san-a' || b.id === 'san-b'
        ? main
        : storages.find((x) => !x.main && b.id === `extra-${x.index}`);
    const fill =
      b.id === 'pbs'
        ? fillOf('pbs', null)
        : p && fillOf(boxOf(p), spaceOf(config, p)?.plannedFill ?? null, TARGET_FILL);
    if (fill) {
      b.fill = fill;
      // In full, else the number alone; the bar is there in any case.
      const sub = [fill.text, `${fill.percent} %`]
        .map((x) => [b.sub, x].filter(Boolean).join(' · '))
        .find((x) => x.length * 4.8 <= b.w - 12);
      if (!b.failed && sub) b.sub = sub;
    }
    const glyph = b.front || b.cells ? null : glyphOf(b);
    if (glyph) b.glyph = glyph;
    // On its edge, where no text is; that of a switch is on its front.
    const at = b.front ? [b.x + b.w - 9, b.front.y + b.front.h / 2] : [b.x + 10, b.y];
    Object.assign(b, lightAt(b.id, at[0]!, at[1]!));
  }

  const caption = [
    d.isCluster
      ? t.captionCluster(d.nodeCount, d.expectedVotes, d.quorum, d.survives)
      : t.captionStandalone,
    swCount > 2
      ? t.manySwitches(allSwitches(config).length)
      : swCount === 2
        ? t.redundantSwitches
        : t.singleSwitch,
  ].join(' · ');

  return {
    width: W,
    height,
    rooms,
    wide,
    boxes,
    nodes,
    edges,
    lanes,
    junctions,
    failureOptions: failureOptions(config, plan, locale, true),
    failure,
    caption,
    legend: TRAFFIC.filter((tone) => used.has(tone)).map((tone) => ({
      tone,
      label: t.legend[tone],
    })),
  };
}

/** Every kind of traffic a link carries (a bond often carries several). */
/** Whether the networks of the VMs go over this link; before there is any, their bridge counts. */
function hasVms(link: Link, plan: NetworkPlan): boolean {
  const nets = plan.assignments.filter((a) => a.role === 'vm');
  return nets.length > 0 ? nets.some((a) => a.link === link.name) : link.purposes.includes('frontend'); // prettier-ignore
}

export function linkTraffic(link: Link, plan: NetworkPlan, cephPublic: boolean): Traffic[] {
  const all = link.purposes.map((p) => PURPOSE_TONE[p]).filter((t): t is Traffic => isTraffic(t));
  // With tunnels the VMs go over the port of the servers' own network, not over the bridge.
  const away = link.purposes.includes('frontend') && !link.purposes.includes('bridge') && !hasVms(link, plan); // prettier-ignore
  const own = away ? all.filter((t) => t !== 'vm') : all;
  // A Corosync ring can ride on a link whose main purpose is something else (link1 on mgmt).
  const ring = plan.assignments.some(
    (a) => a.link === link.name && (a.role === 'corosync0' || a.role === 'corosync1'),
  );
  // Shared storage can ride on a link whose main purpose is something else (a VM bond).
  // So can migration, which counts as storage traffic, and the management network.
  const has = (role: string) =>
    plan.assignments.some((a) => a.link === link.name && a.role === role);
  const storage = has('storage') || has('storage2') || has('migration');
  // With Ceph as primary storage the storage network is Ceph's public network.
  const ceph =
    cephPublic &&
    (link.purposes.includes('storage') ||
      plan.assignments.some((a) => a.link === link.name && a.role === 'cephPublic'));
  return [
    ...new Set<Traffic>([
      ...own,
      ...(hasVms(link, plan) ? (['vm'] as const) : []),
      ...(storage ? (['storage'] as const) : []),
      ...(ceph ? (['ceph'] as const) : []),
      ...(has('management') ? (['management'] as const) : []),
      ...(ring ? (['corosync'] as const) : []),
      ...(plan.nets.some((n) => n.link === link.name) ? (['server'] as const) : []),
    ]),
  ];
}

/** Wizard steps a link belongs to. */
function linkSteps(link: Link): WizardStep[] {
  return [...new Set(link.purposes.flatMap((p) => PURPOSE_STEPS[p]))];
}
