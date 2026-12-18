import { MESSAGES } from '../i18n/messages.ts';
import type { Locale } from '../i18n/types.ts';
import { csvFile } from '../lib/csv.ts';
import {
  NIC_SPEED_GBPS,
  NIC_SPEED_LABEL,
  derive,
  isMetro,
  METRO_NAMES,
  sanPortSpeed,
} from '../model/derive.ts';
import type { CephMedia, NicSpeed, ProjectConfig } from '../model/schema.ts';
import { osdLayout } from './cephCapacity.ts';
import type { NetworkPlan } from './networkGenerator.ts';
import { allNodes } from './networkRenderer.ts';
import { switchPortPlan } from './switchPortPlan.ts';

/**
 * What to order for the plan (PLAN.md v1.6 item 3): counts only, no prices, each with the
 * reason it is needed. Pure; built from the plan, the port plan and the disk layout.
 */

export type BomGroup = 'servers' | 'disks' | 'network' | 'other';
export const BOM_GROUPS: readonly BomGroup[] = ['servers', 'disks', 'network', 'other'];

export interface BomLine {
  /** Stable id of the line, e.g. `cable-25G` (for tests and keys). */
  id: string;
  group: BomGroup;
  count: number;
  item: string;
  reason: string;
}

const bySpeed = (a: NicSpeed, b: NicSpeed) => NIC_SPEED_GBPS[a] - NIC_SPEED_GBPS[b];
/** Up to 2.5 GbE is cabled in copper (RJ45); faster ports take DAC or fibre. */
const copper = (s: NicSpeed) => NIC_SPEED_GBPS[s] <= 2.5;

export function billOfMaterials(
  config: ProjectConfig,
  plan: NetworkPlan,
  locale: Locale = 'en',
): BomLine[] {
  const t = MESSAGES[locale].engine.bom;
  const d = derive(config);
  const nodes = allNodes(config);
  const n = nodes.length;
  const lines: BomLine[] = [];
  const add = (id: string, group: BomGroup, count: number, item: string, reason: string) => {
    if (count > 0) lines.push({ id, group, count, item, reason });
  };
  const speed = (s: NicSpeed) => NIC_SPEED_LABEL[s];
  const cableItem = (s: NicSpeed) =>
    copper(s) ? t.copperCable(speed(s)) : s === '10G' ? t.tenGigCable : t.fastCable(speed(s));

  // ---- Servers: the hosts, their network ports and boot devices
  add('servers', 'servers', n, t.servers, n > 1 ? t.serversCluster(n) : t.serversSingle);
  // One line per speed, RDMA-capable ports (RoCE v2) on a line of their own.
  const ports = new Map<string, { s: NicSpeed; rdma: boolean; perServer: number }>();
  for (const g of config.network.nicGroups) {
    const key = `${g.speed}${g.rdma ? '-rdma' : ''}`;
    const p = ports.get(key) ?? { s: g.speed, rdma: !!g.rdma, perServer: 0 };
    ports.set(key, { ...p, perServer: p.perServer + g.count });
  }
  for (const [key, { s, rdma, perServer }] of [...ports].sort(
    ([, a], [, b]) => bySpeed(a.s, b.s) || Number(a.rdma) - Number(b.rdma),
  ))
    add(
      `nic-${key}`,
      'servers',
      perServer * n,
      rdma ? t.rdmaNicPorts(speed(s)) : t.nicPorts(speed(s)),
      t.perServer(perServer),
    );
  const { bootDisk } = config.storage;
  if (bootDisk === 'zfs-mirror') add('boot', 'servers', 2 * n, t.bootSsd, t.bootMirror);
  else if (bootDisk === 'single') add('boot', 'servers', n, t.bootSsd, t.bootSingle);
  else add('boot', 'servers', n, t.bootKit, t.bootKitReason);

  // ---- Disks: Ceph OSDs, grouped by kind and size
  if (config.storage.primary === 'ceph') {
    const groups = new Map<string, { media: CephMedia; sizeTb: number; perNode: number[] }>();
    for (const node of nodes) {
      const layout = osdLayout(config, node.index);
      const key = `${layout.media}-${layout.osdSizeTb}`;
      const g = groups.get(key) ?? { media: layout.media, sizeTb: layout.osdSizeTb, perNode: [] };
      g.perNode.push(layout.osdsPerNode);
      groups.set(key, g);
    }
    for (const [key, g] of groups) {
      const total = g.perNode.reduce((a, b) => a + b, 0);
      const even = g.perNode.length === n && g.perNode.every((c) => c === g.perNode[0]);
      add(
        `osd-${key}`,
        'disks',
        total,
        t.osd(t.media[g.media], MESSAGES[locale].common.num(String(g.sizeTb))),
        even ? t.osdEven(g.perNode[0]!) : t.osdServers(g.perNode.length),
      );
    }
  }

  // ---- Network: switches, cables from the port plan, peer link, mesh
  const portPlan = switchPortPlan(config, plan);
  const swCount = portPlan.switches.length;
  if (plan.links.some((l) => !l.purposes.includes('unused'))) {
    const most = Math.max(...portPlan.switches.map((s) => s.total));
    add(
      'switches',
      'network',
      swCount,
      swCount > 1 ? t.switchesRedundant : t.switch,
      t.switchPorts(most, swCount),
    );
    const cables = new Map<NicSpeed, number>();
    for (const sw of portPlan.switches)
      for (const r of sw.rows) cables.set(r.speed, (cables.get(r.speed) ?? 0) + 1);
    for (const [s, count] of [...cables].sort(([a], [b]) => bySpeed(a, b)))
      add(`cable-${s}`, 'network', count, cableItem(s), copper(s) ? t.toSwitch : t.toSwitchFast);
    if (swCount > 1) add('peer-link', 'network', 2, t.peerLink, t.peerLinkReason);
  }
  if (plan.mesh) {
    const s = plan.nics.find((x) => x.name === plan.mesh!.ports[0])?.speed;
    if (s)
      add(
        'mesh',
        'network',
        plan.mesh.cabling.length,
        copper(s) ? t.copperCable(speed(s)) : t.meshCable(speed(s)),
        t.meshReason(n),
      );
  }
  const hba = config.storage.primary === 'shared-block' ? sanPortSpeed(config.storage) : null;
  const san = config.storage.primary === 'shared-block' ? config.storage.sharedBlockProtocol : null;
  if (hba && (san === 'fc' || san === 'nvme-fc'))
    add(
      san,
      'network',
      n * config.storage.multipathPaths,
      san === 'fc' ? t.fcPorts(hba.speed) : t.nvmeFcPorts(hba.speed),
      t.fcReason(config.storage.multipathPaths, isMetro(config.storage)),
    );
  if (hba && config.storage.sharedBlockProtocol === 'sas') {
    add(
      'sas',
      'network',
      n * config.storage.multipathPaths,
      t.sasPorts(hba.speed),
      t.fcReason(config.storage.multipathPaths, isMetro(config.storage)),
    );
    add(
      'sas-cable',
      'network',
      n * config.storage.multipathPaths,
      t.sasCable(hba.speed),
      t.sasCableReason,
    );
  }

  // ---- Other machines: witness, backup, shared storage
  if (d.hasQDevice) add('qdevice', 'other', 1, t.qdevice, t.qdeviceReason);
  const { pbsPlacement, offsiteCopy } = config.backup;
  if (d.usesPbs && pbsPlacement !== 'vm')
    add('pbs', 'other', 1, t.pbs, pbsPlacement === 'remote' ? t.pbsRemote : t.pbsDedicated);
  if (d.usesVeeam) add('veeam', 'other', 1, t.veeam, t.veeamReason);
  if (d.hasBackup && offsiteCopy) add('offsite', 'other', 1, t.offsite, t.offsiteReason);
  if (config.storage.primary === 'shared-block') {
    const m = config.storage.sanMirror;
    const names = METRO_NAMES[m.vendor];
    if (isMetro(config.storage)) {
      add('san', 'other', 2, t.san, t.sanMetroReason(names?.feature ?? t.metroOther));
      if (m.witness)
        add('metro-witness', 'other', 1, names?.witness ?? t.metroWitness, t.metroWitnessReason);
    } else add('san', 'other', 1, t.san, t.sharedReason);
  }
  if (config.storage.primary === 'shared-file') add('nas', 'other', 1, t.nas, t.sharedReason);

  return lines;
}

/** The bill of materials as CSV: group, count, item, reason. */
export function bomCsv(lines: BomLine[], locale: Locale = 'en'): string {
  const t = MESSAGES[locale].engine.bom;
  return csvFile(
    t.csvHeader,
    lines.map((l) => [t.groups[l.group], l.count, l.item, l.reason]),
  );
}
