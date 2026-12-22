import { ssdClasses } from './ssdWear.ts';
import type { SsdClass } from '../model/schema.ts';
import { MESSAGES } from '../i18n/messages.ts';
import type { Locale } from '../i18n/types.ts';
import { configForNode } from '../model/nicNames.ts';
import { csvFile } from '../lib/csv.ts';
import {
  NIC_SPEED_GBPS,
  NIC_SPEED_LABEL,
  derive,
  isMetro,
  METRO_NAMES,
  sanPortSpeed,
  switchesActAsOne,
} from '../model/derive.ts';
import type { CephMedia, NicSpeed, ProjectConfig } from '../model/schema.ts';
import { osdLayout } from './cephCapacity.ts';
import type { NetworkPlan } from './networkGenerator.ts';
import { allNodes } from './networkRenderer.ts';
import { powerPlan } from './power.ts';
import { windowsLicensing } from '../model/windowsLicensing.ts';
import { switchPortPlan } from './switchPortPlan.ts';
import { oobCables, oobPlan } from './oobPlan.ts';
import {
  dualHomed,
  qdeviceDualHomed,
  storageDualHomed,
  switchedStorages,
} from './switchFailure.ts';
import { formatEuro, licensing, TIER_NAME } from '../model/licensing.ts';
import { hasCeph, onHba, planStorages, isLocal, storageNodes } from '../model/extraStorage.ts';

/**
 * What to order for the plan (PLAN.md v1.6 item 3): counts, each with the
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
  /** Subscriptions with their list price; off for a document without costs. */
  prices = true,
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
  const ports = new Map<string, { s: NicSpeed; rdma: boolean; perServer: number[] }>();
  nodes.forEach((node, i) => {
    for (const g of configForNode(config, node.index).network.nicGroups) {
      const key = `${g.speed}${g.rdma ? '-rdma' : ''}`;
      const p = ports.get(key) ?? { s: g.speed, rdma: !!g.rdma, perServer: nodes.map(() => 0) };
      p.perServer[i]! += g.count;
      ports.set(key, p);
    }
  });
  for (const [key, { s, rdma, perServer }] of [...ports].sort(
    ([, a], [, b]) => bySpeed(a.s, b.s) || Number(a.rdma) - Number(b.rdma),
  ))
    add(
      `nic-${key}`,
      'servers',
      perServer.reduce((sum, c) => sum + c, 0),
      rdma ? t.rdmaNicPorts(speed(s)) : t.nicPorts(speed(s)),
      t.perServer([...new Set(perServer)].length === 1 ? `${perServer[0]}` : perServer.join('/')),
    );
  const { bootDisk } = config.storage;
  const ssd = ssdClasses(config);
  /** The class in the name, so nobody orders the wrong kind. */
  const classed = (item: string, c: SsdClass | undefined) =>
    c ? `${item}, ${t.ssdClass[c]}` : item;
  const bootSsd = classed(t.bootSsd, ssd.boot);
  if (bootDisk === 'zfs-mirror') add('boot', 'servers', 2 * n, bootSsd, t.bootMirror);
  else if (bootDisk === 'single') add('boot', 'servers', n, bootSsd, t.bootSingle);
  else add('boot', 'servers', n, t.bootKit, t.bootKitReason);

  // ---- Disks: Ceph OSDs, grouped by kind and size
  if (hasCeph(config)) {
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
        classed(
          t.osd(t.media[g.media], MESSAGES[locale].common.num(String(g.sizeTb))),
          g.media === 'hdd' ? undefined : ssd.data,
        ),
        even ? t.osdEven(g.perNode[0]!) : t.osdServers(g.perNode.length),
      );
    }
  }

  if (config.storage.primary === 'zfs-replication' && config.storage.zfs.place === 'own') {
    const { zfs } = config.storage;
    add(
      'zfs',
      'disks',
      zfs.disksPerNode * storageNodes(config).length,
      classed(
        t.zfsDisk(t.media[zfs.media], MESSAGES[locale].common.num(String(zfs.diskSizeTb))),
        zfs.media === 'hdd' ? undefined : ssd.data,
      ),
      t.osdEven(zfs.disksPerNode),
    );
  }

  // ---- Network: switches, cables from the port plan, peer link, mesh
  const portPlan = switchPortPlan(config, plan);
  const swCount = portPlan.switches.length;
  if (plan.links.some((l) => !l.purposes.includes('unused'))) {
    const most = Math.max(...portPlan.switches.map((s) => s.rows.length));
    const oobMost = Math.max(...portPlan.switches.map((s) => s.oob));
    add(
      'switches',
      'network',
      swCount,
      switchesActAsOne(config) ? t.switchesRedundant : t.switch,
      t.switchPorts(most, swCount) + (oobMost ? `; ${t.oobPorts(oobMost)}` : ''),
    );
    const cables = new Map<NicSpeed, number>();
    for (const sw of portPlan.switches)
      for (const r of sw.rows) cables.set(r.speed, (cables.get(r.speed) ?? 0) + 1);
    for (const [s, count] of [...cables].sort(([a], [b]) => bySpeed(a, b)))
      add(`cable-${s}`, 'network', count, cableItem(s), copper(s) ? t.toSwitch : t.toSwitchFast);
    if (switchesActAsOne(config)) add('peer-link', 'network', 2, t.peerLink, t.peerLinkReason);
  }
  // Out-of-band management: a switch of its own and a patch cable per port.
  const oob = oobPlan(config, locale);
  if (oob.placement === 'separate')
    add('oob-switch', 'network', 1, t.oobSwitch, t.oobSwitchReason(oobCables(oob)));
  add('oob-cable', 'network', oobCables(oob), t.copperCable(speed('1G')), t.oobCableReason);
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
  // HBA ports and cables of every SAN on FC or SAS: the main one, then the extra ones.
  for (const p of planStorages(config).filter(onHba)) {
    const hba = sanPortSpeed({
      sharedBlockProtocol: p.blockProtocol,
      sanPortSpeed: p.sanPortSpeed,
    })!;
    const san = p.blockProtocol;
    const metro = p.main && isMetro(config.storage);
    const why = (reason: string) => (p.main ? reason : t.forStorage(p.id, reason));
    const id = (base: string) => (p.main ? base : `${base}-${p.id}`);
    if (san === 'fc' || san === 'nvme-fc')
      add(
        id(san),
        'network',
        n * p.paths,
        san === 'fc' ? t.fcPorts(hba.speed) : t.nvmeFcPorts(hba.speed),
        why(t.fcReason(p.paths, metro)),
      );
    if (san === 'sas') {
      add(
        id('sas'),
        'network',
        n * p.paths,
        t.sasPorts(hba.speed),
        why(t.fcReason(p.paths, metro)),
      );
      add(id('sas-cable'), 'network', n * p.paths, t.sasCable(hba.speed), why(t.sasCableReason));
    }
  }

  const power = powerPlan(config);
  if (power) {
    // The same size everywhere: the larger room decides.
    const va = Math.max(...power.rooms.map((r) => r.va ?? 0));
    add('ups', 'other', power.count, t.ups(va), t.upsReason(config.power.runtimeMin));
    if (config.power.connection === 'network')
      add('ups-card', 'other', power.count, t.upsCard, t.upsCardReason);
  }

  // ---- Other machines: witness, backup, shared storage
  if (d.hasQDevice)
    add(
      'qdevice',
      'other',
      1,
      t.qdevice,
      qdeviceDualHomed(config) ? `${t.qdeviceReason}; ${t.dualNics}` : t.qdeviceReason,
    );
  const { pbsPlacement, offsiteCopy } = config.backup;
  // A host with a second NIC on the other switch says so (backup.dualUplink).
  const nics = (host: 'pbs' | 'veeam', reason: string) =>
    dualHomed(config, host) ? `${reason}; ${t.dualNics}` : reason;
  if (d.usesPbs && pbsPlacement !== 'vm')
    add(
      'pbs',
      'other',
      1,
      t.pbs,
      pbsPlacement === 'remote' ? t.pbsRemote : nics('pbs', t.pbsDedicated),
    );
  if (d.usesVeeam) add('veeam', 'other', 1, t.veeam, nics('veeam', t.veeamReason));
  if (d.hasBackup && offsiteCopy) add('offsite', 'other', 1, t.offsite, t.offsiteReason);
  // A NAS or Ethernet SAN cabled to both switches says so (storage.sharedDualUplink).
  const switched = storageDualHomed(config)
    ? new Set(switchedStorages(config).map((p) => p.id))
    : new Set<string>();
  const cabled = (id: string, reason: string) =>
    switched.has(id) ? `${reason}; ${t.bothSwitches}` : reason;
  const mainId = planStorages(config)[0]!.id;
  if (config.storage.primary === 'shared-block') {
    const m = config.storage.sanMirror;
    const names = METRO_NAMES[m.vendor];
    if (isMetro(config.storage)) {
      add('san', 'other', 2, t.san, t.sanMetroReason(names?.feature ?? t.metroOther));
      if (m.witness)
        add('metro-witness', 'other', 1, names?.witness ?? t.metroWitness, t.metroWitnessReason);
    } else add('san', 'other', 1, t.san, cabled(mainId, t.sharedReason));
  }
  if (config.storage.primary === 'shared-file')
    add('nas', 'other', 1, t.nas, cabled(mainId, t.sharedReason));
  if (config.storage.primary === 'local' && config.storage.local.place === 'own')
    add(
      'local',
      'disks',
      storageNodes(config).length,
      config.storage.local.type === 'dir' ? t.localDir : t.localLvm,
      t.localReason(MESSAGES[locale].storage.step.extra.contents.images),
    );
  // Extra storages (v1.13 item 4): another array or NAS, or disks for local storage.
  for (const p of planStorages(config).filter((x) => !x.main)) {
    const holds = p.content.map((c) => MESSAGES[locale].storage.step.extra.contents[c]).join(', ');
    if (p.kind === 'shared-block')
      add(`san-${p.id}`, 'other', 1, t.san, cabled(p.id, t.forStorage(p.id, holds)));
    else if (p.kind === 'shared-file')
      add(`nas-${p.id}`, 'other', 1, t.nas, cabled(p.id, t.forStorage(p.id, holds)));
    else if (isLocal(p))
      add(
        `local-${p.id}`,
        'disks',
        storageNodes(config, p).length,
        p.kind === 'local-zfs' ? t.localZfs : p.kind === 'local-dir' ? t.localDir : t.localLvm,
        t.forStorage(p.id, t.localReason(holds)),
      );
  }

  // ---- Proxmox subscriptions, with their list price
  const lic = licensing(config);
  const priced = (reason: string, eur: number) =>
    prices ? `${reason}; ${t.listPrice(formatEuro(eur, locale))}` : reason;
  if (lic.pve.choice !== 'none')
    add(
      'pve-subscription',
      'other',
      lic.sockets,
      t.subscription('Proxmox VE', TIER_NAME[lic.pve.choice]),
      priced(t.perSocket(lic.servers, lic.socketsPerServer), lic.pve.perYear),
    );
  if (lic.pbs && lic.pbs.choice !== 'none')
    add(
      'pbs-subscription',
      'other',
      1,
      t.subscription('Proxmox Backup Server', TIER_NAME[lic.pbs.choice]),
      priced(t.perBackupServer, lic.pbs.perYear),
    );

  // ---- Windows Server: core licences and client access licences
  const win = windowsLicensing(config);
  if (win) {
    const w = config.windows;
    const edition = w.edition === 'datacenter' ? 'Datacenter' : 'Standard';
    if (win.total === null)
      add('windows-cores', 'other', 1, t.windowsOpen(edition), t.windowsOpenReason);
    else
      add(
        'windows-cores',
        'other',
        win.total,
        t.windowsCores(edition),
        win.byVm
          ? t.windowsByVm(w.vms, Math.max(8, w.vcpusPerVm))
          : t.windowsByCore(win.servers, win.cores!, win.sets),
      );
    if (w.cals) add('windows-cals', 'other', w.cals, t.cal(w.calType, false), t.calReason);
    if (w.rdsCals) add('windows-rds', 'other', w.rdsCals, t.cal(w.calType, true), t.rdsReason);
  }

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
