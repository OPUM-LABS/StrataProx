import {
  isMetro,
  isTwoSites,
  METRO_NAMES,
  sanLabel,
  serversAt,
  serversAtA,
  siteName,
} from '../model/derive.ts';
import { NIC_SPEED_LABEL } from '../model/derive.ts';
import { cephCapacity, formatTb, osdLayout } from './cephCapacity.ts';
import { MESSAGES } from '../i18n/messages.ts';
import type { Locale } from '../i18n/types.ts';
import type { ProjectConfig } from '../model/schema.ts';
import type { WizardStep } from '../lib/hashNav.ts';
import { planNetwork, type Link, type LinkPurpose, type NetworkPlan } from './networkGenerator.ts';
import { allNodes, roleIp } from './networkRenderer.ts';
import {
  failureOptions,
  scenarioFits,
  simulateFailure,
  type FailureOption,
  type FailureScenario,
  type FailureSim,
} from './failures.ts';
import {
  QDEVICE_SWITCH,
  backupSwitch,
  dualHomed,
  STORAGE_SWITCH,
  qdeviceDualHomed,
  storageDualHomed,
  switchCabling,
  switchedStorages,
  switchesOf,
} from './switchFailure.ts';
import { hasCeph, onEthernet, planStorages } from '../model/extraStorage.ts';

/**
 * Layout model for the live topology diagram. Pure: positions are computed here (and
 * unit-tested); the React component only draws them. Every element carries the wizard
 * steps it belongs to, so the diagram can highlight what the current step changes.
 */

export type Tone =
  'vm' | 'storage' | 'ceph' | 'management' | 'corosync' | 'backup' | 'witness' | 'muted' | 'danger';

export interface Pt {
  x: number;
  y: number;
}

/** Kinds of traffic the diagram can be filtered by (the legend's entries). */
export type Traffic = 'vm' | 'management' | 'corosync' | 'storage' | 'ceph' | 'backup' | 'witness';
export const TRAFFIC: readonly Traffic[] = [
  'vm',
  'management',
  'corosync',
  'storage',
  'ceph',
  'backup',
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
}

export interface TopoRow extends Carries {
  label: string;
  detail: string;
  tone: Tone;
}

export interface TopoNode extends TopoBox {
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
  tone: Tone;
  dashed?: boolean;
}

/** A connection point: a dot where a drop or riser meets a lane. */
export interface TopoJunction extends Tagged {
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

export interface Topology {
  width: number;
  height: number;
  /** Wide layout: lane labels say what they carry, side boxes sit next to the switches. */
  wide: boolean;
  boxes: TopoBox[];
  nodes: TopoNode[];
  edges: TopoEdge[];
  lanes: TopoLane[];
  junctions: TopoJunction[];
  /** Nodes not drawn individually (large clusters). */
  hiddenNodes: number;
  /** The failures to offer, for the "simulate a failure" buttons. */
  failureOptions: FailureOption[];
  /** The simulated failure, when one was asked for. */
  failure?: FailureSim;
  caption: string;
  legend: { tone: Traffic; label: string }[];
}

const PAD = 16;
const SWITCH_H = 48;
const SIDE_H = 40;
const LANE_GAP = 26;
const ROW_H = 17;
const MAX_DRAWN = 4;
/** Narrowest server card (wide / narrow layout); below this fewer servers are drawn. */
const MIN_NODE_W = { wide: 112, narrow: 84 };
/** From this width lane labels say what each lane carries and side boxes flank the switches. */
const WIDE = 680;

const PURPOSE_TONE: Record<LinkPurpose, Tone> = {
  frontend: 'vm',
  storage: 'storage',
  cephCluster: 'ceph',
  management: 'management',
  corosync: 'corosync',
  unused: 'muted',
};

const PURPOSE_STEPS: Record<LinkPurpose, WizardStep[]> = {
  frontend: ['network'],
  storage: ['network', 'storage'],
  cephCluster: ['network', 'storage'],
  management: ['network'],
  corosync: ['network', 'cluster'],
  unused: ['network'],
};

type TopologyTexts = (typeof MESSAGES)['en']['engine']['topology'];

const linkTone = (l: Link): Tone => PURPOSE_TONE[l.purposes[0] ?? 'unused'];

function linkLabel(l: Link): string {
  const speed = NIC_SPEED_LABEL[l.members[0]!.speed].replace(' GbE', 'G');
  return l.kind === 'bond' ? `${l.name} ${l.members.length}×${speed}` : `${l.name} ${speed}`;
}

/** Roles each link carries, short (for the row detail). */
function linkDetail(
  l: Link,
  plan: NetworkPlan,
  t: TopologyTexts,
  sdnTags: string,
  /** The storages sharing the storage traffic, named when there are several (v1.13 item 4). */
  storageNames = '',
): string {
  const parts = l.purposes.map((p) =>
    p === 'frontend' && sdnTags
      ? `${t.purpose[p]} (${t.sdnVlans(sdnTags)})`
      : p === 'storage' && storageNames
        ? `${t.purpose[p]} (${storageNames})`
        : t.purpose[p],
  );
  const extra = plan.assignments
    .filter((a) => a.link === l.name && (a.role === 'corosync0' || a.role === 'corosync1'))
    .map((a) => (a.role === 'corosync0' ? 'link0' : 'link1'));
  const roles = [...new Set(parts)];
  if (extra.length && !l.purposes.includes('corosync'))
    roles.push(t.corosyncLinks(extra.join('+')));
  return roles.join(', ');
}

export interface TopologyOptions {
  /** Width to lay out for, in CSS pixels (the diagram's real width, so text keeps its size). */
  width?: number;
  /** Simulate this failure. */
  failure?: FailureScenario | null;
}

export function buildTopology(
  config: ProjectConfig,
  plan: NetworkPlan = planNetwork(config),
  locale: Locale = 'en',
  { width = 760, failure: failureScenario = null }: TopologyOptions = {},
): Topology {
  const W = Math.max(360, Math.round(width));
  const wide = W >= WIDE;
  const t = MESSAGES[locale].engine.topology;
  const num = MESSAGES[locale].common.num;
  const d = plan.derived;
  const allHosts = allNodes(config);
  const { storage, backup, network, cluster } = config;
  /** VLAN tags of an SDN VLAN zone, shown on the lane that carries the guests. */
  const sdnTags =
    network.stack === 'sdn' && network.sdn.zoneType === 'vlan'
      ? network.sdn.vnets.map((v) => v.tag).join(', ')
      : '';
  const redundant = network.switch.redundantSwitches;
  const swCount = redundant ? 2 : 1;
  const boxes: TopoBox[] = [];
  const edges: TopoEdge[] = [];
  const lanes: TopoLane[] = [];
  const junctions: TopoJunction[] = [];
  const uplinks = plan.links.filter((l) => !l.purposes.includes('unused'));
  const unused = plan.links.filter((l) => l.purposes.includes('unused'));
  const cephPublic = hasCeph(config);
  const storages = planStorages(config);
  const ethernet = storages.filter(onEthernet);
  const storageNames = ethernet.length > 1 ? ethernet.map((p) => p.id).join(', ') : '';
  // A NAS and an Ethernet SAN hang off the switches like any other host: their cables run up
  // a channel between the lane labels and the lanes. Switch B's cables lie inside A's.
  const switchedIds = new Set(switchedStorages(config).map((p) => p.id));
  const storageSwitches = swCount > 1 && storageDualHomed(config) ? [1, 0] : [STORAGE_SWITCH];
  const cableCount = switchedIds.size * storageSwitches.length;
  const channel = cableCount ? cableCount * 5 + 4 : 0;

  // ---- Side boxes: the witness, the backup target(s) and the offsite copy
  const showWitness = d.isCluster && (d.hasQDevice || d.isEvenNodeCount);
  const witness: TopoBox | null = showWitness
    ? {
        id: 'qdevice',
        x: 0,
        y: 0,
        w: 0,
        h: 0,
        title: d.hasQDevice ? t.qdevice.title : t.qdevice.missingTitle,
        sub: d.hasQDevice ? cluster.qdeviceAddress || 'corosync-qnetd' : t.qdevice.missingSub,
        tone: d.hasQDevice ? 'witness' : 'danger',
        traffic: ['witness'],
        dashed: !d.hasQDevice,
        steps: ['cluster'],
      }
    : null;
  const backups: TopoBox[] = [];
  const side = (id: string, title: string, sub: string, tone: Tone, dashed = false): TopoBox => ({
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
        vm ? t.pbs.vmTitle : t.pbs.title,
        vm ? t.pbs.vmSub : placement === 'remote' ? t.pbs.remoteSub : t.pbs.dedicatedSub,
        vm ? 'danger' : 'backup',
        vm,
      ),
    );
  }
  if (d.usesVeeam) backups.push(side('veeam', t.veeam.title, t.veeam.sub, 'backup'));
  if (!d.hasBackup)
    backups.push(side('no-backup', t.noBackup.title, t.noBackup.sub, 'danger', true));
  const offsite: TopoBox | null =
    d.hasBackup && backup.offsiteCopy
      ? { ...side('offsite', t.offsite, '', 'backup', true), sub: undefined }
      : null;
  /** Backup boxes that are reached over the network (not a VM, not "no backup"). */
  const linked = (b: TopoBox) =>
    b.id !== 'no-backup' && !(b.id === 'pbs' && backup.pbsPlacement === 'vm');

  /** Backup boxes with a second NIC on Switch A (`backup.dualUplink`). */
  const dual = backups.filter(
    (b) => linked(b) && (b.id === 'pbs' || b.id === 'veeam') && dualHomed(config, b.id),
  );

  // ---- Vertical bands: (narrow: side row) · switches · lanes · servers · storage
  /** The QDevice with a second NIC on the last switch (`cluster.qdeviceDualUplink`). */
  const qdeviceDual = witness !== null && qdeviceDualHomed(config);
  // Wide: room above the switches for the lines over to the other switch.
  const overTop = dual.length + (qdeviceDual ? 1 : 0);
  let top = 16 + (wide && overTop ? 6 + 6 * overTop : 0);
  const narrowSides = !wide && (witness !== null || backups.length > 0);
  if (narrowSides) {
    const row = [...(witness ? [witness] : []), ...backups, ...(offsite ? [offsite] : [])];
    const gap = 12;
    const bw = (W - 2 * PAD - gap * (row.length - 1)) / row.length;
    row.forEach((b, i) => Object.assign(b, { x: PAD + i * (bw + gap), y: top, w: bw, h: SIDE_H }));
    boxes.push(...row);
    if (offsite) {
      const from = backups.at(-1)!;
      edges.push({
        id: 'offsite-sync',
        d: `M${from.x + from.w} ${from.y + from.h / 2} H${offsite.x}`,
        tone: 'backup',
        dashed: true,
        steps: ['backup'],
      });
    }
    top += SIDE_H + 26;
  }
  const switchY = top;
  const gutter = (wide ? 150 : 54) + channel;
  const areaL = PAD + gutter;
  const areaR = W - PAD;

  // ---- Switches (wide: witness to the left, backups to the right)
  const sideW = 150;
  let midL = areaL;
  let midR = areaR;
  if (wide) {
    if (witness) {
      Object.assign(witness, { x: PAD, y: switchY, w: sideW, h: SWITCH_H });
      boxes.push(witness);
      midL = Math.max(areaL, PAD + sideW + 28);
    }
    if (backups.length) {
      const bh = backups.length > 1 ? 30 : SWITCH_H;
      backups.forEach((b, i) =>
        Object.assign(b, { x: W - PAD - sideW, y: switchY + i * (bh + 6), w: sideW, h: bh }),
      );
      boxes.push(...backups);
      midR = W - PAD - sideW - 28;
      if (offsite) {
        const last = backups.at(-1)!;
        Object.assign(offsite, {
          x: last.x + 20,
          y: last.y + last.h + 22,
          w: sideW - 20,
          // Room for a second line ("sync stopped") when a failure cuts the backup server off.
          h: 32,
        });
        boxes.push(offsite);
        edges.push({
          id: 'offsite-sync',
          d: `M${last.x + 30} ${last.y + last.h} V${offsite.y}`,
          tone: 'backup',
          dashed: true,
          steps: ['backup'],
        });
      }
    }
  }
  const swGap = 28;
  const swW = Math.min(230, (midR - midL - swGap * (swCount - 1)) / swCount);
  const swTotal = swW * swCount + swGap * (swCount - 1);
  const swX0 = midL + (midR - midL - swTotal) / 2;
  const caps = [
    network.switch.vlan8021q ? t.switchCaps.vlan : t.switchCaps.noVlan,
    network.switch.lacp8023ad ? t.switchCaps.lacp : t.switchCaps.noLacp,
  ].join(' · ');
  const switches: TopoBox[] = Array.from({ length: swCount }, (_, i) => ({
    id: `switch${i}`,
    x: swX0 + i * (swW + swGap),
    y: switchY,
    w: swW,
    h: SWITCH_H,
    title: swCount === 2 ? t.switchTitleRedundant('AB'[i]!) : t.switchTitle,
    sub: swCount === 2 ? t.switchSubRedundant(caps) : caps,
    tone: 'muted',
    steps: ['network'],
  }));
  boxes.push(...switches);
  if (swCount === 2) {
    const a = switches[0]!;
    edges.push({
      id: 'isl',
      d: `M${a.x + a.w} ${a.y + a.h / 2} H${a.x + a.w + swGap}`,
      tone: 'muted',
      width: 3,
      steps: ['network'],
    });
  }

  // Witness and backups reach the switches: beside them (wide) or from the row above.
  const first = switches[0]!;
  const last = switches.at(-1)!;
  if (witness) {
    const tone = d.hasQDevice ? 'witness' : 'danger';
    const dashed = !d.hasQDevice;
    if (wide)
      edges.push({
        id: 'qdevice-link',
        d: `M${witness.x + witness.w} ${switchY + SWITCH_H / 2} H${first.x}`,
        tone,
        traffic: ['witness'],
        dashed,
        steps: ['cluster'],
      });
    else {
      const cx = witness.x + witness.w / 2;
      const tx = Math.min(Math.max(cx, first.x + 14), first.x + first.w - 14);
      edges.push({
        id: 'qdevice-link',
        d: `M${cx} ${witness.y + witness.h} V${switchY - 16} H${tx} V${switchY}`,
        tone,
        traffic: ['witness'],
        dashed,
        steps: ['cluster'],
      });
    }
  }
  backups.filter(linked).forEach((b, i) => {
    if (wide) {
      edges.push({
        id: `${b.id}-link`,
        // A lower box still meets the switch's side, not the empty space below it.
        d: `M${b.x} ${Math.min(b.y + b.h / 2, switchY + SWITCH_H - 8)} H${last.x + last.w}`,
        tone: 'backup',
        dashed: b.id === 'pbs' && backup.pbsPlacement === 'remote',
        steps: ['backup'],
      });
      return;
    }
    const cx = b.x + b.w / 2;
    const tx = Math.min(Math.max(cx, last.x + 14 + i * 8), last.x + last.w - 14 - i * 8);
    edges.push({
      id: `${b.id}-link`,
      d: `M${cx} ${b.y + b.h} V${switchY - 9} H${tx} V${switchY}`,
      tone: 'backup',
      dashed: b.id === 'pbs' && backup.pbsPlacement === 'remote',
      steps: ['backup'],
    });
  });
  // The second NIC goes to Switch A: wide, out of the box's right side and over the top of
  // the switches; narrow, down from the box left of the first line, which heads right to B.
  if (switches.length > 1)
    dual.forEach((b, k) => {
      const aMid = first.x + first.w / 2 + k * 8;
      const d = wide
        ? `M${b.x + b.w} ${b.y + 10} H${b.x + b.w + 8 - k * 3} V${switchY - 6 - k * 6} H${aMid} V${switchY}`
        : (() => {
            const cx = b.x + b.w / 2 - 12;
            const tx = Math.min(Math.max(cx, first.x + 14 + k * 8), first.x + first.w - 14 - k * 8);
            return `M${cx} ${b.y + b.h} V${switchY - 9} H${tx} V${switchY}`;
          })();
      edges.push({ id: `${b.id}-link-a`, d, tone: 'backup', steps: ['backup'] });
    });
  // The QDevice's second NIC goes to the last switch: wide, out of its left side and over the
  // top, above the backup's lines; narrow, right of its first line, on a higher level.
  if (witness && qdeviceDual && switches.length > 1) {
    const level = switchY - 6 - dual.length * 6;
    const d = wide
      ? `M${witness.x} ${witness.y + 10} H${witness.x - 8} V${level} H${last.x + last.w / 2} V${switchY}`
      : (() => {
          const cx = witness.x + witness.w / 2 + 12;
          const tx = Math.min(Math.max(cx, last.x + 14), last.x + last.w - 14);
          return `M${cx} ${witness.y + witness.h} V${switchY - 21} H${tx} V${switchY}`;
        })();
    edges.push({
      id: 'qdevice-link-b',
      d,
      tone: 'witness',
      traffic: ['witness'],
      steps: ['cluster'],
    });
  }

  // ---- Lanes, one per uplink
  // Below the switches and anything beside them (the offsite copy hangs lower).
  const cableLevel = (c: number) => switchY + SWITCH_H + 8 + (cableCount - 1 - c) * 5;
  const laneTop = Math.max(
    Math.max(switchY + SWITCH_H, ...boxes.map((b) => b.y + b.h)) + 28,
    cableCount ? cableLevel(0) + 16 : 0,
  );
  const laneY = (li: number) => laneTop + li * LANE_GAP;
  const nodeY = uplinks.length ? laneY(uplinks.length - 1) + 32 : switchY + SWITCH_H + 40;

  // ---- Servers
  const gap = wide ? 20 : 12;
  const minW = wide ? MIN_NODE_W.wide : MIN_NODE_W.narrow;
  const fits = Math.floor((areaR - areaL + gap) / (minW + gap));
  const maxDrawn = Math.max(2, Math.min(MAX_DRAWN, fits));
  const drawnCount = d.nodeCount > maxDrawn ? maxDrawn - 1 : d.nodeCount;
  const hiddenNodes = d.nodeCount - drawnCount;
  const slots = drawnCount + (hiddenNodes > 0 ? 1 : 0);
  // Two sites: a wider gap before the first server of site B, when it is drawn.
  const splitAt = isTwoSites(config) ? serversAtA(config) : Infinity;
  const siteGap = splitAt < slots ? gap * 2 : 0;
  const nodeW = Math.min(240, (areaR - areaL - gap * (slots - 1) - siteGap) / slots);
  const rowX0 = areaL + (areaR - areaL - (nodeW * slots + gap * (slots - 1) + siteGap)) / 2;
  const slotX = (i: number) => rowX0 + i * (nodeW + gap) + (i >= splitAt ? siteGap : 0);
  const rows: TopoRow[] = [
    ...uplinks.map((l) => ({
      label: linkLabel(l),
      detail: linkDetail(l, plan, t, sdnTags, storageNames),
      tone: linkTone(l),
      traffic: linkTraffic(l, plan, cephPublic),
      link: l.name,
    })),
    ...(plan.mesh
      ? [
          {
            label: plan.mesh.ports.join(' '),
            detail: plan.mesh.role === 'cephPublic' ? t.meshRow.ceph : t.meshRow.storage,
            tone: 'ceph' as Tone,
            link: 'mesh',
          },
        ]
      : []),
    ...unused.map((l) => ({
      label: linkLabel(l),
      detail: t.purpose.unused,
      tone: 'muted' as Tone,
    })),
  ];
  const stacked = nodeW < 150;
  const nodeH = 40 + (stacked ? 12 : 0) + rows.length * ROW_H + 6;
  const portX = (x: number, w: number, i: number, n: number) => x + ((i + 1) * w) / (n + 1);
  const nodes: TopoNode[] = allHosts.slice(0, drawnCount).map((h, i) => {
    const x = slotX(i);
    return {
      id: `node${h.index}`,
      x,
      y: nodeY,
      w: nodeW,
      h: nodeH,
      title: h.hostname,
      sub: roleIp(plan, 'management', h) ?? '',
      tone: 'muted',
      rows,
      stacked,
      ports: uplinks.map((l, li) => ({
        x: portX(x, nodeW, li, uplinks.length),
        label: l.name,
        tone: linkTone(l),
        traffic: linkTraffic(l, plan, cephPublic),
        link: l.name,
      })),
      steps: ['cluster'],
    };
  });
  const drawnNodes = [...nodes];
  if (hiddenNodes > 0) {
    nodes.push({
      id: 'more',
      x: slotX(drawnCount),
      y: nodeY,
      w: nodeW,
      h: nodeH,
      title: t.moreNodes(hiddenNodes),
      sub: `… ${allHosts.at(-1)!.hostname}`,
      tone: 'muted',
      dashed: true,
      rows: [],
      ports: [],
      steps: ['cluster'],
    });
  }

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
  const reach = uplinks.map((l) => switchesOf(cabling, l.name));
  const laneXs: number[][] = uplinks.map(() => []);
  switches.forEach((s, si) => {
    const mine = uplinks.map((_, li) => li).filter((li) => reach[li]!.includes(si));
    mine.forEach((li, k) => {
      const link = uplinks[li]!;
      const x = clear(portX(s.x, s.w, k, mine.length), s.x + 8, s.x + s.w - 8);
      const y = laneY(li);
      const steps = linkSteps(link);
      const carries = { traffic: linkTraffic(link, plan, cephPublic), link: link.name };
      edges.push({
        ...carries,
        id: `sw${si}-${link.name}`,
        d: `M${x} ${s.y + s.h} V${y}`,
        tone: linkTone(link),
        dashed: link.bondMode === 'active-backup' && si === 1,
        width: link.kind === 'bond' ? 2 : 1.5,
        steps,
      });
      junctions.push({ x, y, tone: linkTone(link), steps, ...carries });
      laneXs[li]!.push(x);
    });
  });
  drawnNodes.forEach((n) =>
    uplinks.forEach((link, li) => {
      const x = n.ports[li]!.x;
      const y = laneY(li);
      const steps = linkSteps(link);
      const carries = { traffic: linkTraffic(link, plan, cephPublic), link: link.name };
      edges.push({
        ...carries,
        id: `${n.id}-${link.name}`,
        d: `M${x} ${n.y} V${y}`,
        tone: linkTone(link),
        width: link.kind === 'bond' ? 2 : 1.5,
        steps,
      });
      junctions.push({ x, y, tone: linkTone(link), steps, ...carries });
      laneXs[li]!.push(x);
    }),
  );
  const more = nodes.find((n) => n.id === 'more');
  uplinks.forEach((link, li) => {
    const x1 = PAD + gutter - 6;
    const labelEnd = channel ? x1 - channel : undefined;
    const x2 = Math.max(x1 + 12, ...laneXs[li]!, more ? more.x + 24 : 0);
    lanes.push({
      id: `lane-${link.name}`,
      y: laneY(li),
      x1,
      ...(labelEnd !== undefined && { labelEnd }),
      x2,
      label: wide ? linkLabel(link) : link.name,
      detail: wide ? linkDetail(link, plan, t, sdnTags, storageNames) : undefined,
      tone: linkTone(link),
      traffic: linkTraffic(link, plan, cephPublic),
      link: link.name,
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
  const busExtras = pathExtras.filter((p) => !switchedIds.has(p.id));
  /** Boxes of the switched storages, top to bottom, for their cables to the switches. */
  const switchedBoxes: TopoBox[] = [];
  const band = busExtras.length ? 4 + busExtras.length * 6 : 0;
  const busY = (k: number) => bottom + 6 + k * 6;
  let y = bottom + 16 + band;
  const center = (n: TopoNode) => n.x + n.w / 2;

  // Two sites: a label under each site's servers; the 'more' box belongs to site B.
  const siteSpans: { x: number; w: number }[] = [];
  if (isTwoSites(config)) {
    ([0, 1] as const).forEach((site) => {
      const group = nodes.filter((n, i) => (i >= splitAt || n.id === 'more' ? 1 : 0) === site);
      if (!group.length) return;
      const x = group[0]!.x;
      const w = group.at(-1)!.x + group.at(-1)!.w - x;
      siteSpans[site] = { x, w };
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
    y = bottom + 30 + band;
  }

  if (plan.mesh) {
    const mesh = plan.mesh;
    const np = mesh.ports.length;
    const pairs = mesh.cabling.filter((c) => c.a.node <= drawnCount && c.b.node <= drawnCount);
    pairs.forEach((c, i) => {
      const a = drawnNodes[c.a.node - 1]!;
      const b = drawnNodes[c.b.node - 1]!;
      const ax = portX(a.x, a.w, Math.max(0, mesh.ports.indexOf(c.a.port)), np);
      const bx = portX(b.x, b.w, Math.max(0, mesh.ports.indexOf(c.b.port)), np);
      const ty = bottom + band + 14 + i * 10;
      edges.push({
        id: `mesh-${mesh.cabling.indexOf(c)}`,
        link: 'mesh',
        d: `M${ax} ${bottom} V${ty} H${bx} V${bottom}`,
        tone: 'ceph',
        width: 2,
        steps: ['storage', 'network'],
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
      tone: 'ceph',
      steps: ['storage', 'network'],
    });
    y += 20;
  }

  if (storage.primary === 'zfs-replication' && d.isCluster && drawnNodes.length > 1) {
    const a = drawnNodes[0]!;
    for (let i = 1; i < drawnNodes.length; i++) {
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
      });
    }
    y += drawnNodes.length * 10 + 6;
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

  /** The Ceph box: the OSDs of each server in a cell under it, then the pool. */
  const cephBox = (at: number, title?: string): TopoBox => {
    const cap = cephCapacity(config);
    const { x, w } = span();
    const cells: TopoCell[] = nodes.map((n, i) => {
      if (n.id === 'more') return { x: n.x + 6, w: n.w - 12, text: '…' };
      const layout = osdLayout(config, i + 1);
      return {
        x: n.x + 6,
        w: n.w - 12,
        text: t.osdCell(n.title, layout.osdsPerNode, num(formatTb(layout.osdSizeTb))),
      };
    });
    return {
      id: 'ceph',
      x,
      y: at,
      w,
      h: 70,
      cells,
      title: title ?? t.cephTitle(d.nodeCount),
      sub: t.cephSub(cap.osdCount, num(formatTb(cap.usableTb)), cap.size, cap.minSize),
      tone: d.nodeCount < 3 ? 'danger' : 'ceph',
      dashed: d.nodeCount < 3,
      steps: ['storage'],
    };
  };
  if (storage.primary === 'ceph') {
    boxes.push(cephBox(y));
    // With a mesh the cabling already shows the Ceph network; skip the OSD drop lines.
    if (!plan.mesh)
      drawnNodes.forEach((n) =>
        edges.push({
          id: `${n.id}-osd`,
          d: `M${center(n)} ${bottom} V${y}`,
          tone: 'ceph',
          width: 1.5,
          steps: ['storage'],
        }),
      );
    y += 70 + 14;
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
        title: t.sanMetroTitle(side.toUpperCase()),
        sub: t.sanSub(sanLabel(storage), storage.multipathPaths),
        tone: 'storage',
        steps: ['storage'],
      });
      edges.push({
        id: `san-bus-${side}`,
        d: `M${bx + bw / 2} ${bus} V${by}`,
        tone: 'storage',
        width: 1.5,
        steps: ['storage'],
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
    });
    drawnNodes.forEach((n) =>
      edges.push({
        id: `${n.id}-san`,
        d: `M${center(n)} ${bottom} V${bus}`,
        tone: 'storage',
        width: 1.5,
        steps: ['storage'],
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
        title: names?.witness ?? t.sanWitness,
        sub: t.sanWitnessSub,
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
      });
      y += 8 + 34 + 14;
    }
  } else if (storage.primary === 'shared-block' || storage.primary === 'shared-file') {
    const block = storage.primary === 'shared-block';
    const { x, w } = span();
    const by = y + 22;
    boxes.push({
      id: 'shared-storage',
      x,
      y: by,
      w,
      h: 40,
      title: block ? 'SAN' : 'NAS',
      sub: block
        ? t.sanSub(sanLabel(storage), storage.multipathPaths)
        : t.nasSub(storage.sharedFileProtocol.toUpperCase()),
      tone: 'storage',
      steps: ['storage'],
    });
    const paths = block ? Math.min(storage.multipathPaths, 2) : 1;
    const main = storages.find((p) => p.main);
    if (main && switchedIds.has(main.id)) switchedBoxes.push(boxes.at(-1)!);
    else
      drawnNodes.forEach((n) => {
        for (let p = 0; p < paths; p++) {
          const px = center(n) + (p - (paths - 1) / 2) * 10;
          edges.push({
            id: `${n.id}-san-${p}`,
            d: `M${px} ${bottom} V${by}`,
            tone: 'storage',
            width: 1.5,
            steps: ['storage'],
          });
        }
      });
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
              ...span(),
              y: at,
              h: 40,
              title: t.extraTitle(ex.kinds[p.kind as 'shared-file' | 'shared-block'], p.id),
              sub: `${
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
              tone,
              steps: ['storage'],
            };
      boxes.push(box);
      if (k < 0) {
        switchedBoxes.push(box);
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
        });
      edges.push({
        ...carries,
        id: `extra-${p.index}-bus`,
        d: `M${tx} ${by} H${dropX(drawnNodes.at(-1)!)}`,
        tone,
        width: 1.25,
        steps: ['storage'],
      });
      edges.push({
        ...carries,
        id: `extra-${p.index}-trunk`,
        d: `M${tx} ${by} V${box.y + 20} H${box.x}`,
        tone,
        width: 1.25,
        steps: ['storage'],
      });
      y = box.y + box.h + 6;
    });
    if (pathExtras.length) y += 8;
  }
  for (const p of storages.filter((x) => x.kind === 'local-zfs' || x.kind === 'local-lvm')) {
    boxes.push({
      id: `extra-${p.index}`,
      x: PAD,
      y,
      w: W - 2 * PAD,
      h: 0,
      title: t.extraLocal(
        p.id,
        ex.kinds[p.kind as 'local-zfs' | 'local-lvm'],
        p.content.map((c) => ex.contents[c]).join(', '),
      ),
      tone: 'muted',
      steps: ['storage'],
    });
    y += 20;
  }

  // Cables of the switched storages: out of the box's left side, up the channel, along under
  // the switches and up into one. The outer a cable runs, the higher it turns and the further
  // left it enters, so none crosses another of them.
  if (cableCount) {
    const x1 = PAD + gutter - 6;
    const cables = switchedBoxes.flatMap((box) => storageSwitches.map((si, i) => ({ box, si, i })));
    const entryRank = cables.map(
      (cable, c) => cables.slice(c + 1).filter((o) => o.si === cable.si).length,
    );
    cables.forEach(({ box, si, i }, c) => {
      const sw = switches[si]!;
      const x = x1 - 4 - c * 5;
      const from = box.y + box.h / 2 - ((storageSwitches.length - 1) * 8) / 2 + i * 8;
      const entry = sw.x + 5 + entryRank[c]! * 4;
      edges.push({
        id: `sw${si}-storage-${box.id}`,
        d: `M${box.x} ${from} H${x} V${cableLevel(c)} H${entry} V${sw.y + sw.h}`,
        tone: 'storage',
        traffic: ['storage'],
        width: 1.25,
        steps: ['storage'],
      });
    });
  }

  const sideBottom = Math.max(0, ...boxes.map((b) => b.y + b.h));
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
      ? simulateFailure(config, plan, failureScenario, locale)
      : undefined;
  const sc = failure?.scenario;
  if (failure && sc?.kind === 'switch') {
    const f = sc.index;
    Object.assign(switches[f]!, { failed: true, sub: t.failure.failedSub });
    const cut = new Set<string>(['isl']);
    if (f === QDEVICE_SWITCH) cut.add('qdevice-link');
    if (f === backupSwitch(config)) for (const b of backups) cut.add(`${b.id}-link`);
    if (f === 0) for (const b of dual) cut.add(`${b.id}-link-a`);
    if (f === switches.length - 1) cut.add('qdevice-link-b');
    const down = (link?: string) => link !== undefined && failure.links[link] === 'down';
    for (const e of edges)
      if (cut.has(e.id) || e.id.startsWith(`sw${f}-`) || down(e.link)) e.failed = true;
    for (const j of junctions) if (down(j.link)) j.failed = true;
    // A host on this switch only (the QDevice, the backup server) is out of reach: red too,
    // and so is the offsite copy the backup server feeds (all backup hosts share one switch):
    // no new copies reach it.
    for (const b of boxes) {
      // Out of reach only when every link it has is down (a second NIC keeps it on).
      const own = edges.filter((e) => e.id === `${b.id}-link` || e.id.startsWith(`${b.id}-link-`));
      if (!own.length || !own.every((e) => e.failed)) continue;
      Object.assign(b, { failed: true, sub: t.failure.unreachableSub });
      if (!backups.includes(b)) continue;
      for (const e of edges) if (e.id === 'offsite-sync') e.failed = true;
      if (offsite) Object.assign(offsite, { failed: true, sub: t.failure.syncStoppedSub });
    }
    for (const lane of lanes) {
      const link = uplinks.find((l) => l.name === lane.link);
      if (!link) continue;
      if (failure.links[link.name] === 'down') {
        lane.failed = true;
        lane.detail = t.failure.laneDown;
      } else if (failure.links[link.name] === 'degraded')
        lane.detail = degradedDetail(failure.left[link.name]!, link.members.length);
    }
  }
  // Everything else the failure takes down (lostParts): servers, ports, storage, paths.
  if (failure) {
    const lost = failure.lost;
    const drawnNo = (id: string) => (id.startsWith('node') ? Number(id.slice(4)) : NaN);
    const hidden = (list: number[]) => list.some((x) => !nodes.some((n) => drawnNo(n.id) === x));
    const cut = new Map(lost.cutOff.map((c) => [c.node, c.why]));
    const bondCable = sc?.kind === 'bond-cable' ? sc : null;
    for (const n of nodes) {
      const no = drawnNo(n.id);
      const isMore = n.id === 'more';
      const down = isMore ? hidden(lost.servers) : lost.servers.includes(no);
      const why = isMore
        ? hidden(lost.cutOff.map((c) => c.node))
          ? lost.cutOff[0]!.why
          : undefined
        : cut.get(no);
      if (down) Object.assign(n, { failed: true, sub: t.failure.failedNode });
      else if (why)
        Object.assign(n, {
          failed: true,
          sub: why === 'network' ? t.failure.cutOffNode : t.failure.noQuorumNode,
        });
      for (const p of n.ports)
        if (
          down ||
          (p.link !== undefined && lost.links.includes(p.link)) ||
          (bondCable && bondCable.node === no && bondCable.link === p.link)
        )
          p.failed = true;
      const pathLost = down || lost.storagePaths.includes(no);
      for (const e of edges) {
        if (!e.id.startsWith(`${n.id}-`)) continue;
        const rest = e.id.slice(n.id.length + 1);
        const storagePath = rest === 'osd' || rest === 'san' || /^san-\d+$/.test(rest);
        const extra = /^extra-(\d+)$/.exec(rest);
        const extraId = extra && storages.find((p) => p.index === Number(extra[1]))?.id;
        const extraLost =
          extraId !== undefined && extraId !== null && lost.extraPaths[extraId]?.includes(no);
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
        const cell = ceph.cells?.[o.node - 1];
        if (cell && nodes.some((n) => drawnNo(n.id) === o.node)) cell.failed = true;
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
    const n = nodes.find((x) => x.id === `node${sc.node}`);
    const link = uplinks.find((l) => l.name === sc.link);
    const lane = lanes.find((l) => l.link === sc.link);
    if (n && link && lane) {
      const left = degradedDetail(link.members.length - 1, link.members.length);
      lane.detail = wide ? `${n.title}: ${left}` : left;
    }
  }

  const caption = [
    d.isCluster
      ? t.captionCluster(d.nodeCount, d.expectedVotes, d.quorum, d.toleratedNodeFailures)
      : t.captionStandalone,
    swCount === 2 ? t.redundantSwitches : t.singleSwitch,
  ].join(' · ');

  return {
    width: W,
    height,
    wide,
    boxes,
    nodes,
    edges,
    lanes,
    junctions,
    hiddenNodes,
    failureOptions: failureOptions(config, plan, locale),
    failure,
    caption,
    legend: TRAFFIC.filter((tone) => used.has(tone)).map((tone) => ({
      tone,
      label: t.legend[tone],
    })),
  };
}

/** Every kind of traffic a link carries (a bond often carries several). */
export function linkTraffic(link: Link, plan: NetworkPlan, cephPublic: boolean): Traffic[] {
  const own = link.purposes.map((p) => PURPOSE_TONE[p]).filter((t): t is Traffic => isTraffic(t));
  // A Corosync ring can ride on a link whose main purpose is something else (link1 on mgmt).
  const ring = plan.assignments.some(
    (a) => a.link === link.name && (a.role === 'corosync0' || a.role === 'corosync1'),
  );
  // Shared storage can ride on a link whose main purpose is something else (a VM bond).
  const storage = plan.assignments.some((a) => a.link === link.name && a.role === 'storage');
  // With Ceph as primary storage the storage network is Ceph's public network.
  const ceph =
    cephPublic &&
    (link.purposes.includes('storage') ||
      plan.assignments.some((a) => a.link === link.name && a.role === 'cephPublic'));
  return [
    ...new Set<Traffic>([
      ...own,
      ...(ring ? (['corosync'] as const) : []),
      ...(storage ? (['storage'] as const) : []),
      ...(ceph ? (['ceph'] as const) : []),
    ]),
  ];
}

/** Wizard steps a link belongs to. */
function linkSteps(link: Link): WizardStep[] {
  return [...new Set(link.purposes.flatMap((p) => PURPOSE_STEPS[p]))];
}
