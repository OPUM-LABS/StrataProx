import { NIC_SPEED_LABEL } from '../model/derive.ts';
import { cephCapacity, formatTb } from './cephCapacity.ts';
import { MESH_MODE_LABEL } from '../model/labels.ts';
import type { ProjectConfig } from '../model/schema.ts';
import type { WizardStep } from '../lib/hashNav.ts';
import { planNetwork, type Link, type LinkPurpose, type NetworkPlan } from './networkGenerator.ts';
import { allNodes, roleIp } from './networkRenderer.ts';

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

interface Tagged {
  steps: WizardStep[];
}

export interface TopoBox extends Tagged {
  id: string;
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

export interface TopoRow {
  label: string;
  detail: string;
  tone: Tone;
}

export interface TopoNode extends TopoBox {
  rows: TopoRow[];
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

export interface Topology {
  width: number;
  height: number;
  boxes: TopoBox[];
  nodes: TopoNode[];
  edges: TopoEdge[];
  /** Nodes not drawn individually (large clusters). */
  hiddenNodes: number;
  caption: string;
  legend: { tone: Tone; label: string }[];
}

const WIDTH = 760;
const PAD = 16;
const SWITCH_Y = 16;
const SWITCH_H = 48;
const NODE_Y = 150;
const ROW_H = 17;
const MAX_DRAWN = 4;

const PURPOSE_TONE: Record<LinkPurpose, Tone> = {
  frontend: 'vm',
  storage: 'storage',
  cephCluster: 'ceph',
  management: 'management',
  corosync: 'corosync',
  unused: 'muted',
};

const PURPOSE_SHORT: Record<LinkPurpose, string> = {
  frontend: 'vmbr0 · VMs',
  storage: 'storage',
  cephCluster: 'Ceph cluster',
  management: 'management',
  corosync: 'Corosync',
  unused: 'unused',
};

const PURPOSE_STEPS: Record<LinkPurpose, WizardStep[]> = {
  frontend: ['network'],
  storage: ['network', 'storage'],
  cephCluster: ['network', 'storage'],
  management: ['network'],
  corosync: ['network', 'cluster'],
  unused: ['network'],
};

const linkTone = (l: Link): Tone => PURPOSE_TONE[l.purposes[0] ?? 'unused'];

function linkLabel(l: Link): string {
  const speed = NIC_SPEED_LABEL[l.members[0]!.speed].replace(' GbE', 'G');
  return l.kind === 'bond' ? `${l.name} ${l.members.length}×${speed}` : `${l.name} ${speed}`;
}

/** Roles each link carries, short (for the row detail). */
function linkDetail(l: Link, plan: NetworkPlan): string {
  const parts = l.purposes.map((p) => PURPOSE_SHORT[p]);
  const extra = plan.assignments
    .filter((a) => a.link === l.name && (a.role === 'corosync0' || a.role === 'corosync1'))
    .map((a) => (a.role === 'corosync0' ? 'link0' : 'link1'));
  const roles = [...new Set(parts)];
  if (extra.length && !l.purposes.includes('corosync')) roles.push(`Corosync ${extra.join('+')}`);
  return roles.join(', ');
}

export function buildTopology(
  config: ProjectConfig,
  plan: NetworkPlan = planNetwork(config),
): Topology {
  const d = plan.derived;
  const allHosts = allNodes(config);
  const { storage, backup, network, cluster } = config;
  const redundant = network.switch.redundantSwitches;
  const boxes: TopoBox[] = [];
  const edges: TopoEdge[] = [];

  // ---- Side columns: witness on the left, backup on the right of the switch row
  const sideW = 150;
  const showWitness = d.isCluster && (d.hasQDevice || d.isEvenNodeCount);
  if (showWitness) {
    boxes.push({
      id: 'qdevice',
      x: PAD,
      y: SWITCH_Y,
      w: sideW,
      h: SWITCH_H,
      title: d.hasQDevice ? 'QDevice witness' : 'No QDevice',
      sub: d.hasQDevice ? cluster.qdeviceAddress || 'corosync-qnetd' : 'tie-break vote missing',
      tone: d.hasQDevice ? 'witness' : 'danger',
      dashed: !d.hasQDevice,
      steps: ['cluster'],
    });
  }
  const backupBoxes: TopoBox[] = [];
  if (d.usesPbs) {
    const placement = backup.pbsPlacement;
    backupBoxes.push({
      id: 'pbs',
      x: 0,
      y: 0,
      w: sideW,
      h: 0,
      title: placement === 'vm' ? 'PBS as VM' : 'Backup Server',
      sub:
        placement === 'vm'
          ? 'runs on this cluster'
          : placement === 'remote'
            ? 'PBS · remote site'
            : 'PBS · dedicated host',
      tone: placement === 'vm' ? 'danger' : 'backup',
      dashed: placement === 'vm',
      steps: ['backup'],
    });
  }
  if (d.usesVeeam) {
    backupBoxes.push({
      id: 'veeam',
      x: 0,
      y: 0,
      w: sideW,
      h: 0,
      title: 'Veeam B&R',
      sub: 'Proxmox VE plug-in',
      tone: 'backup',
      steps: ['backup'],
    });
  }
  if (!d.hasBackup) {
    backupBoxes.push({
      id: 'no-backup',
      x: 0,
      y: 0,
      w: sideW,
      h: 0,
      title: 'No backup',
      sub: 'nothing protects the data',
      tone: 'danger',
      dashed: true,
      steps: ['backup'],
    });
  }
  const bh = backupBoxes.length > 1 ? 30 : SWITCH_H;
  backupBoxes.forEach((b, i) => {
    b.x = WIDTH - PAD - sideW;
    b.y = SWITCH_Y + i * (bh + 6);
    b.h = bh;
    boxes.push(b);
  });
  if (d.hasBackup && backup.offsiteCopy) {
    const last = backupBoxes.at(-1)!;
    boxes.push({
      id: 'offsite',
      x: last.x + 20,
      y: last.y + last.h + 22,
      w: sideW - 20,
      h: 26,
      title: 'Offsite copy',
      tone: 'backup',
      dashed: true,
      steps: ['backup'],
    });
    edges.push({
      id: 'offsite-sync',
      d: `M${last.x + 30} ${last.y + last.h} V${last.y + last.h + 22}`,
      tone: 'backup',
      dashed: true,
      steps: ['backup'],
    });
  }

  // ---- Switches in the middle
  const midL = PAD + (showWitness ? sideW + 24 : 0);
  const midR = WIDTH - PAD - (backupBoxes.length ? sideW + 24 : 0);
  const swCount = redundant ? 2 : 1;
  const swGap = 24;
  const swW = Math.min(220, (midR - midL - swGap * (swCount - 1)) / swCount);
  const swTotal = swW * swCount + swGap * (swCount - 1);
  const swX0 = midL + (midR - midL - swTotal) / 2;
  const caps = [
    network.switch.vlan8021q ? '802.1Q' : 'no VLANs',
    network.switch.lacp8023ad ? 'LACP' : 'no LACP',
  ].join(' · ');
  const switches: TopoBox[] = Array.from({ length: swCount }, (_, i) => ({
    id: `switch${i}`,
    x: swX0 + i * (swW + swGap),
    y: SWITCH_Y,
    w: swW,
    h: SWITCH_H,
    title: swCount === 2 ? `Switch ${'AB'[i]}` : 'Switch',
    sub: swCount === 2 ? `${caps} · MLAG/stack` : caps,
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
  // Witness and backup hang off the switch row.
  if (showWitness) {
    const q = boxes.find((b) => b.id === 'qdevice')!;
    edges.push({
      id: 'qdevice-link',
      d: `M${q.x + q.w} ${q.y + q.h / 2} H${switches[0]!.x}`,
      tone: d.hasQDevice ? 'witness' : 'danger',
      dashed: !d.hasQDevice,
      steps: ['cluster'],
      label: d.hasQDevice
        ? { at: { x: (q.x + q.w + switches[0]!.x) / 2, y: q.y + q.h / 2 - 5 }, text: 'TCP 5403' }
        : undefined,
    });
  }
  backupBoxes
    .filter((b) => b.id !== 'no-backup' && !(b.id === 'pbs' && backup.pbsPlacement === 'vm'))
    .forEach((b) => {
      const sw = switches.at(-1)!;
      edges.push({
        id: `${b.id}-link`,
        d: `M${b.x} ${b.y + b.h / 2} H${sw.x + sw.w}`,
        tone: 'backup',
        dashed: b.id === 'pbs' && backup.pbsPlacement === 'remote',
        steps: ['backup'],
      });
    });

  // ---- Nodes
  const drawnCount = d.nodeCount > MAX_DRAWN ? MAX_DRAWN - 1 : d.nodeCount;
  const hosts = allHosts.slice(0, drawnCount);
  const hiddenNodes = d.nodeCount - drawnCount;
  const slots = drawnCount + (hiddenNodes > 0 ? 1 : 0);
  const gap = 24;
  const nodeW = Math.min(230, (WIDTH - 2 * PAD - gap * (slots - 1)) / slots);
  const rowX0 = (WIDTH - (nodeW * slots + gap * (slots - 1))) / 2;
  const uplinks = plan.links.filter((l) => !l.purposes.includes('unused'));
  const unused = plan.links.filter((l) => l.purposes.includes('unused'));

  const rows: TopoRow[] = [
    ...uplinks.map((l) => ({
      label: linkLabel(l),
      detail: linkDetail(l, plan),
      tone: linkTone(l),
    })),
    ...(plan.mesh
      ? [
          {
            label: plan.mesh.ports.join(' '),
            detail: `mesh · ${plan.mesh.role === 'cephPublic' ? 'Ceph' : 'storage'}`,
            tone: 'ceph' as Tone,
          },
        ]
      : []),
    ...unused.map((l) => ({ label: linkLabel(l), detail: 'unused', tone: 'muted' as Tone })),
  ];
  const nodeH = 40 + rows.length * ROW_H + 6;

  const nodes: TopoNode[] = hosts.map((h, i) => ({
    id: `node${h.index}`,
    x: rowX0 + i * (nodeW + gap),
    y: NODE_Y,
    w: nodeW,
    h: nodeH,
    title: h.hostname,
    sub: roleIp(plan, 'management', h) ?? '',
    tone: 'muted',
    rows,
    steps: ['cluster'],
  }));
  if (hiddenNodes > 0) {
    const last = allHosts.at(-1)!;
    nodes.push({
      id: 'more',
      x: rowX0 + drawnCount * (nodeW + gap),
      y: NODE_Y,
      w: nodeW,
      h: nodeH,
      title: `+${hiddenNodes} more`,
      sub: `… ${last.hostname}`,
      tone: 'muted',
      dashed: true,
      rows: [],
      steps: ['cluster'],
    });
  }

  // Uplinks: one line per link and switch it reaches (bonds split across both switches).
  const drawnNodes = nodes.filter((n) => n.id !== 'more');
  const perSwitch = new Map<number, number>();
  const targets: { node: TopoNode; li: number; link: Link; sw: number }[] = [];
  drawnNodes.forEach((node) => {
    uplinks.forEach((link, li) => {
      const sws =
        swCount === 2 && link.kind === 'bond' && link.members.length > 1 ? [0, 1] : [li % swCount];
      for (const sw of sws) {
        targets.push({ node, li, link, sw });
        perSwitch.set(sw, (perSwitch.get(sw) ?? 0) + 1);
      }
    });
  });
  const used = new Map<number, number>();
  // Sort by x so lines into each switch do not cross more than necessary.
  const portX = (node: TopoNode, li: number) => node.x + ((li + 1) * node.w) / (uplinks.length + 1);
  targets
    .sort((a, b) => portX(a.node, a.li) - portX(b.node, b.li))
    .forEach(({ node, li, link, sw }) => {
      const s = switches[sw]!;
      const n = perSwitch.get(sw)!;
      const k = used.get(sw) ?? 0;
      used.set(sw, k + 1);
      const tx = s.x + 10 + ((k + 0.5) * (s.w - 20)) / n;
      const ty = s.y + s.h;
      const px = portX(node, li);
      const py = node.y;
      const my = (ty + py) / 2;
      edges.push({
        id: `${node.id}-${link.name}-sw${sw}`,
        d: `M${px} ${py} C${px} ${my} ${tx} ${my} ${tx} ${ty}`,
        tone: linkTone(link),
        dashed: link.bondMode === 'active-backup' && sw === 1,
        width: link.kind === 'bond' ? 2 : 1.5,
        steps: [...new Set(link.purposes.flatMap((p) => PURPOSE_STEPS[p]))],
      });
    });

  // ---- Below the nodes: mesh, replication, Ceph, SAN/NAS
  let y = NODE_Y + nodeH + 14;
  const center = (n: TopoNode) => n.x + n.w / 2;

  if (plan.mesh) {
    const depthStep = 16;
    const pairs = plan.mesh.cabling.filter((c) => c.a.node <= drawnCount && c.b.node <= drawnCount);
    pairs.forEach((c, i) => {
      const a = drawnNodes[c.a.node - 1]!;
      const b = drawnNodes[c.b.node - 1]!;
      const span = c.b.node - c.a.node;
      const ax = center(a) - 12 + (c.a.node % 3) * 8;
      const bx = center(b) - 12 + (c.b.node % 3) * 8;
      const depth = 14 + span * depthStep;
      edges.push({
        id: `mesh-${i}`,
        d: `M${ax} ${NODE_Y + nodeH} C${ax} ${NODE_Y + nodeH + depth} ${bx} ${NODE_Y + nodeH + depth} ${bx} ${NODE_Y + nodeH}`,
        tone: 'ceph',
        width: 2,
        steps: ['storage', 'network'],
      });
    });
    const maxSpan = Math.max(1, ...pairs.map((c) => c.b.node - c.a.node));
    y = NODE_Y + nodeH + 14 + maxSpan * depthStep + 10;
    boxes.push({
      id: 'mesh-label',
      x: PAD,
      y,
      w: WIDTH - 2 * PAD,
      h: 0,
      title: `Full mesh · ${MESH_MODE_LABEL[plan.mesh.mode]} · direct cables, no switch`,
      tone: 'ceph',
      steps: ['storage', 'network'],
    });
    y += 16;
  }

  if (storage.primary === 'zfs-replication' && d.isCluster && drawnNodes.length > 1) {
    for (let i = 1; i < drawnNodes.length; i++) {
      const a = drawnNodes[0]!;
      const b = drawnNodes[i]!;
      const depth = 12 + i * 12;
      edges.push({
        id: `repl-${i}`,
        d: `M${center(a) + 20} ${NODE_Y + nodeH} C${center(a) + 20} ${y + depth} ${center(b) - 20} ${y + depth} ${center(b) - 20} ${NODE_Y + nodeH}`,
        tone: 'storage',
        dashed: true,
        steps: ['storage'],
      });
    }
    y += 12 + drawnNodes.length * 12;
    boxes.push({
      id: 'repl-label',
      x: PAD,
      y,
      w: WIDTH - 2 * PAD,
      h: 0,
      title: 'Local ZFS on every node · asynchronous replication between nodes',
      tone: 'storage',
      steps: ['storage'],
    });
    y += 16;
  }

  if (storage.primary === 'ceph') {
    const cap = cephCapacity(config);
    const first = nodes[0]!;
    const last = nodes.at(-1)!;
    boxes.push({
      id: 'ceph',
      x: first.x,
      y,
      w: last.x + last.w - first.x,
      h: 34,
      title: `Ceph cluster · MON/MGR/OSDs on ${d.nodeCount === 1 ? 'the node' : `all ${d.nodeCount} nodes`}`,
      sub: `${cap.osdCount} OSDs · ${formatTb(cap.usableTb)} usable · RBD pool size ${cap.size} / min_size ${cap.minSize}, failure domain host`,
      tone: d.nodeCount < 3 ? 'danger' : 'ceph',
      dashed: d.nodeCount < 3,
      steps: ['storage'],
    });
    // With a mesh the cabling already shows the Ceph network; skip the OSD drop lines.
    if (!plan.mesh)
      drawnNodes.forEach((n) =>
        edges.push({
          id: `${n.id}-osd`,
          d: `M${center(n)} ${NODE_Y + nodeH} V${y}`,
          tone: 'ceph',
          width: 1,
          steps: ['storage'],
        }),
      );
    y += 34 + 14;
  }

  if (storage.primary === 'shared-block' || storage.primary === 'shared-file') {
    const block = storage.primary === 'shared-block';
    const w = 260;
    const bx = (WIDTH - w) / 2;
    const by = y + 26;
    boxes.push({
      id: 'shared-storage',
      x: bx,
      y: by,
      w,
      h: 40,
      title: block ? 'SAN' : 'NAS',
      sub: block
        ? `${storage.sharedBlockProtocol === 'fc' ? 'Fibre Channel' : 'iSCSI'} · ${storage.multipathPaths} path${storage.multipathPaths === 1 ? '' : 's'} · shared LVM`
        : `${storage.sharedFileProtocol.toUpperCase()} share`,
      tone: 'storage',
      steps: ['storage'],
    });
    drawnNodes.forEach((n, i) => {
      const tx = bx + ((i + 0.5) * w) / drawnNodes.length;
      const paths = block ? Math.min(storage.multipathPaths, 2) : 1;
      for (let p = 0; p < paths; p++) {
        const px = center(n) + (p - (paths - 1) / 2) * 10;
        edges.push({
          id: `${n.id}-san-${p}`,
          d: `M${px} ${NODE_Y + nodeH} C${px} ${by - 10} ${tx + p * 6} ${y} ${tx + p * 6} ${by}`,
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
      x: PAD,
      y,
      w: WIDTH - 2 * PAD,
      h: 0,
      title: 'Local ZFS on the node · no replication target',
      tone: 'muted',
      steps: ['storage'],
    });
    y += 16;
  }

  const height = Math.max(y + 8, NODE_Y + nodeH + 24);

  const tonesUsed = new Set<Tone>(uplinks.map(linkTone));
  if (plan.mesh || storage.primary === 'ceph') tonesUsed.add('ceph');
  if (storage.primary !== 'ceph') tonesUsed.add('storage');
  const LEGEND: { tone: Tone; label: string }[] = [
    { tone: 'vm', label: 'VM / frontend' },
    { tone: 'management', label: 'Management' },
    { tone: 'corosync', label: 'Corosync' },
    { tone: 'storage', label: 'Storage / migration' },
    { tone: 'ceph', label: 'Ceph / mesh' },
  ];

  const caption = [
    d.isCluster
      ? `${d.nodeCount}-node cluster · ${d.expectedVotes} votes, quorum ${d.quorum}, tolerates ${d.toleratedNodeFailures} node failure${d.toleratedNodeFailures === 1 ? '' : 's'}`
      : 'Standalone node',
    `${swCount === 2 ? 'redundant switches' : 'single switch'}`,
  ].join(' · ');

  return {
    width: WIDTH,
    height,
    boxes,
    nodes,
    edges,
    hiddenNodes,
    caption,
    legend: LEGEND.filter((l) => tonesUsed.has(l.tone)),
  };
}
