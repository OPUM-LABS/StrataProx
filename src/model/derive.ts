// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { MESSAGES } from '../i18n/messages.ts';
import type { Locale } from '../i18n/types.ts';
import {
  SAN_PORT_SPEEDS,
  type HbaProtocol,
  type QdeviceRoom,
  type MetroVendor,
  type NicSpeed,
  type ProjectConfig,
  type SanPortSpeed,
  type SanProtocol,
  type ServerRoom,
} from './schema.ts';
import { hasBackup, usesOther, usesPbs, usesVeeam } from './backupTargets.ts';
import { fullMeshInEffect } from './inactive.ts';
import { disksStay, hasCeph } from './extraStorage.ts';
import { networkSwitches, pairFrom, pickedIndex, roomOfSwitch } from './switches.ts';

export const NIC_SPEED_GBPS: Record<NicSpeed, number> = {
  '1G': 1,
  '2.5G': 2.5,
  '10G': 10,
  '25G': 25,
  '40G': 40,
  '100G': 100,
};

export const NIC_SPEED_LABEL: Record<NicSpeed, string> = {
  '1G': '1 GbE',
  '2.5G': '2.5 GbE',
  '10G': '10 GbE',
  '25G': '25 GbE',
  '40G': '40 GbE',
  '100G': '100 GbE',
};

export const SAN_PROTOCOL_LABEL: Record<SanProtocol, string> = {
  iscsi: 'iSCSI',
  fc: 'Fibre Channel',
  sas: 'SAS',
  'nvme-tcp': 'NVMe/TCP',
  'nvme-roce': 'NVMe/RoCE',
  'nvme-fc': 'NVMe/FC',
};

/** NVMe over Fabrics (any transport) rather than SCSI. */
export const isNvme = (p: SanProtocol): boolean => p.startsWith('nvme-');
/** Runs on HBAs of its own (FC, SAS, NVMe/FC) rather than on the Ethernet NICs. */
export const usesHba = (p: SanProtocol): p is HbaProtocol => p in SAN_PORT_SPEEDS;

/** Default host port speed when switching to a protocol (FC 32G, SAS-3 12G). */
export const SAN_DEFAULT_SPEED = { fc: '32G', sas: '12G', 'nvme-fc': '32G' } as const;

/**
 * The HBA port speed of a Fibre Channel or SAS SAN, in Gbit/s and as a label; null for
 * iSCSI (it uses the NICs). A speed the protocol does not offer falls back to its default.
 */
export function sanPortSpeed(
  storage: Pick<ProjectConfig['storage'], 'sharedBlockProtocol' | 'sanPortSpeed'>,
): { speed: SanPortSpeed; gbps: number; label: string } | null {
  const p = storage.sharedBlockProtocol;
  if (!usesHba(p)) return null;
  const offered: readonly SanPortSpeed[] = SAN_PORT_SPEEDS[p];
  const speed = offered.includes(storage.sanPortSpeed)
    ? storage.sanPortSpeed
    : SAN_DEFAULT_SPEED[p];
  return { speed, gbps: parseInt(speed, 10), label: `${speed} ${p === 'sas' ? 'SAS' : 'FC'}` };
}

/** `iSCSI`, `Fibre Channel 32G`, `SAS 12G`: the SAN protocol with its port speed. */
export function sanLabel(
  storage: Pick<ProjectConfig['storage'], 'sharedBlockProtocol' | 'sanPortSpeed'>,
): string {
  const speed = sanPortSpeed(storage);
  return `${SAN_PROTOCOL_LABEL[storage.sharedBlockProtocol]}${speed ? ` ${speed.speed}` : ''}`;
}

/**
 * The array feature of a metro pair and its witness, by vendor; null for `other`, whose
 * names come from the texts.
 */
export const METRO_NAMES: Record<
  MetroVendor,
  { feature: string; short: string; witness: string } | null
> = {
  'huawei-hypermetro': {
    feature: 'Huawei HyperMetro',
    short: 'HyperMetro',
    witness: 'HyperMetro quorum server',
  },
  'ibm-hyperswap': {
    feature: 'IBM HyperSwap',
    short: 'HyperSwap',
    witness: 'IP quorum application',
  },
  'dell-powerstore-metro': {
    feature: 'Dell PowerStore Metro Volume',
    short: 'Metro',
    witness: 'Metro Witness',
  },
  'netapp-smas': {
    feature: 'NetApp SnapMirror active sync',
    short: 'SM-as',
    witness: 'ONTAP Mediator',
  },
  'pure-activecluster': {
    feature: 'Pure Storage ActiveCluster',
    short: 'ActiveCluster',
    witness: 'Pure mediator',
  },
  other: null,
};

// ---- Rooms (v1.14): where each part stands. A room has its own power and fire protection.

/** The room of a server (1-based): 0 for A, 1 for B. */
export const siteOf = (config: ProjectConfig, node: number): 0 | 1 =>
  config.rooms.servers[node - 1] === 'b' ? 1 : 0;

/** The servers (1-based) in room A (0) or B (1). */
export const serversAt = (config: ProjectConfig, site: 0 | 1): number[] =>
  Array.from({ length: config.cluster.nodeCount }, (_, i) => i + 1).filter(
    (n) => siteOf(config, n) === site,
  );

/** A cluster stretched over two rooms: servers in room A and in room B. */
export const isTwoSites = (config: ProjectConfig): boolean =>
  config.cluster.deployment === 'cluster' &&
  config.cluster.nodeCount >= 2 &&
  serversAt(config, 0).length > 0 &&
  serversAt(config, 1).length > 0;

export const SITE_LETTER = ['A', 'B'] as const;
export const ROOM_LETTER = ['A', 'B', 'C', 'D'] as const;

/** A room: A and B for the servers, C for the QDevice, `offsite` (D) for the offsite copy. */
export type Room = 'a' | 'b' | 'c' | 'offsite';
const ROOM_INDEX: Record<Room, number> = { a: 0, b: 1, c: 2, offsite: 3 };

/** A room as the plan names it: its own name, else its letter (`A`, `B`, `C`, `D`). */
export const roomName = (config: ProjectConfig, room: Room): string =>
  config.rooms.names[ROOM_INDEX[room]]?.trim() || ROOM_LETTER[ROOM_INDEX[room]]!;
/** Room A (0) or B (1) by name. */
export const siteName = (config: ProjectConfig, site: 0 | 1): string =>
  roomName(config, site === 0 ? 'a' : 'b');

const ROOM_OF_SITE = ['a', 'b'] as const;
/** The room of a server site (0 = A, 1 = B). */
export const siteRoom = (site: 0 | 1): 'a' | 'b' => ROOM_OF_SITE[site];
/** The site of a server room. */
export const roomSite = (room: 'a' | 'b'): 0 | 1 => (room === 'a' ? 0 : 1);

export const isHomelab = ({ meta }: ProjectConfig): boolean => meta.purpose === 'homelab';

/**
 * Whether the switches must act as one (MLAG, MC-LAG or stacking): two of them, and bonds that
 * use both links at once. Without LACP a bond uses one link at a time, which works across any two.
 */
export const switchesActAsOne = ({ network }: ProjectConfig): boolean =>
  network.switch.redundantSwitches && network.switch.lacp8023ad;

/** The room of a switch, by its number (model/switches.ts). */
export const switchRoom = (config: ProjectConfig, index: number): ServerRoom =>
  roomOfSwitch(config, index);
/** The room of the main SAN or NAS (one array; a metro pair has one array in A and in B). */
export const storageRoom = (config: ProjectConfig): ServerRoom => config.rooms.storage;
/** The room of an extra NAS or SAN. */
export const extraRoom = (config: ProjectConfig, index: number): ServerRoom =>
  config.storage.extra[index]?.room ?? 'a';
/** The room of the out-of-band switch. */
export const oobRoom = (config: ProjectConfig): ServerRoom => config.rooms.oob;
/** The room of the QDevice. */
export const qdeviceRoom = (config: ProjectConfig): QdeviceRoom => config.rooms.qdevice;
/**
 * Whether the votes of the QDevice are gone when this room fails: it stands there, or the only
 * switch it hangs on does.
 */
export function qdeviceFailsWith(config: ProjectConfig, room: ServerRoom): boolean {
  if (config.cluster.deployment !== 'cluster' || config.cluster.qdevice !== 'available')
    return false;
  if (qdeviceRoom(config) === room) return true;
  const { qdeviceDualUplink, qdeviceUplink } = config.cluster;
  if (!config.network.switch.redundantSwitches) return switchRoom(config, 0) === room;
  const pick = pickedIndex(config, qdeviceUplink) ?? 0;
  // Without a choice it hangs on switch A (engine/switchFailure.ts).
  return (qdeviceDualUplink ? pairFrom(config, pick) : [pick]).every(
    (i) => switchRoom(config, i) === room,
  );
}
/**
 * The room of the backup server: a remote PBS stands offsite (room D); none for a PBS in a VM
 * (it runs on the servers), without a backup, or for a product that is not part of the plan.
 */
export function backupRoom(config: ProjectConfig): Room | null {
  const { backup } = config;
  if (backup.solution === 'none' || backup.solution === 'other') return null;
  const pbs = usesPbs(config);
  if (pbs && backup.pbsPlacement === 'remote') return 'offsite';
  if (pbs && backup.pbsPlacement === 'vm' && !usesVeeam(config)) return null;
  return config.rooms.backup;
}

/** The room of a Datacenter Manager on a machine of its own; null without one. */
export const managerRoom = ({ manager }: ProjectConfig): ServerRoom | null =>
  manager?.place === 'own' ? (manager.room ?? 'a') : null;

/** Whether something stands in room A or B: servers, a switch, storage or a host. */
export function roomInUse(config: ProjectConfig, room: 'a' | 'b'): boolean {
  const { storage } = config;
  const shared = storage.primary === 'shared-block' || storage.primary === 'shared-file';
  return (
    serversAt(config, roomSite(room)).length > 0 ||
    networkSwitches(config).some((i) => switchRoom(config, i) === room) ||
    (shared && (isMetro(storage) || storageRoom(config) === room)) ||
    storage.extra.some(
      (e) => (e.kind === 'shared-file' || e.kind === 'shared-block') && e.room === room,
    ) ||
    backupRoom(config) === room ||
    managerRoom(config) === room ||
    (config.cluster.deployment === 'cluster' &&
      config.cluster.qdevice === 'available' &&
      qdeviceRoom(config) === room)
  );
}

/** Rooms A and B both in use: a room can fail while the other carries on. */
export const twoRoomsInUse = (config: ProjectConfig): boolean =>
  roomInUse(config, 'a') && roomInUse(config, 'b');

/** A SAN of two mirrored arrays (metro pair). Not over SAS: it is cabled to one array. */
export const isMetro = (storage: ProjectConfig['storage']): boolean =>
  storage.primary === 'shared-block' &&
  storage.sharedBlockProtocol !== 'sas' &&
  storage.sanMirror.mode === 'metro';

export interface Derived {
  isCluster: boolean;
  nodeCount: number;
  isEvenNodeCount: boolean;
  hasQDevice: boolean;
  /** Votes the QDevice holds: 1 on an even node count, N−1 on an odd one; 0 without. */
  qdeviceVotes: number;
  /** Corosync votes: one per node plus one for a QDevice. */
  expectedVotes: number;
  /** Votes required for quorum (strict majority). */
  quorum: number;
  /** Node failures the cluster survives while keeping quorum (QDevice assumed reachable). */
  toleratedNodeFailures: number;
  /**
   * Servers that can be down at once without the cluster or its storage standing still: the
   * majority alone promises more than Ceph or a single replica can hold.
   */
  survives: number;
  /** HA needs a quorate cluster that can lose a node: ≥ 3 votes. */
  haCapable: boolean;
  totalNics: number;
  /** Per-NIC speeds in Gbit/s, sorted ascending. */
  nicSpeedsGbps: number[];
  slowestNicGbps: number;
  fastestNicGbps: number;
  /** Number of NICs at or above 10 GbE. */
  fastNicCount: number;
  hasRedundantNics: boolean;
  isHyperConverged: boolean;
  isFullMesh: boolean;
  hasBackup: boolean;
  usesPbs: boolean;
  usesVeeam: boolean;
  /** A product StrataProx neither sets up nor reads. */
  usesOther: boolean;
  /** Backups go straight to a storage, without a backup server or a product. */
  onlyStorage: boolean;
  /** The jobs of Veeam or another product: no server tells which guests they cover. */
  ownJobs: boolean;
}

/**
 * `pvecm qdevice setup` refuses an odd node count unless forced: there the QDevice holds N−1
 * votes (lms algorithm).
 */
export const qdeviceSetupCommand = (config: ProjectConfig, witness: string): string =>
  `pvecm qdevice setup ${witness}${
    config.cluster.deployment === 'cluster' && config.cluster.nodeCount % 2 === 1 ? ' --force' : ''
  }`;

/** Facts computed once from the config and shared by the rule engine and all generators. */
export function derive(config: ProjectConfig): Derived {
  const { cluster, network } = config;
  const isCluster = cluster.deployment === 'cluster';
  const nodeCount = isCluster ? cluster.nodeCount : 1;
  const hasQDevice = isCluster && cluster.qdevice === 'available';

  // corosync-qdevice: one vote on an even count (ffsplit), N−1 on an odd count (lms), as
  // `pvecm qdevice setup` configures it.
  const qdeviceVotes = hasQDevice ? (nodeCount % 2 === 0 ? 1 : nodeCount - 1) : 0;
  const expectedVotes = nodeCount + qdeviceVotes;
  const quorum = Math.floor(expectedVotes / 2) + 1;
  const toleratedNodeFailures = isCluster ? Math.min(nodeCount - 1, expectedVotes - quorum) : 0;

  // Ceph stops where fewer than two copies are left, and without a majority of its monitors.
  const storageSurvives = hasCeph(config)
    ? Math.min(config.storage.ceph.replicas - 2, nodeCount >= 3 ? 1 : 0)
    : config.storage.primary === 'zfs-replication' && !disksStay(config)
      ? 1
      : toleratedNodeFailures;

  const nicSpeedsGbps = network.nicGroups
    .flatMap((g) => Array<number>(g.count).fill(NIC_SPEED_GBPS[g.speed]))
    .sort((a, b) => a - b);

  return {
    isCluster,
    nodeCount,
    isEvenNodeCount: nodeCount % 2 === 0,
    hasQDevice,
    qdeviceVotes,
    expectedVotes,
    quorum,
    toleratedNodeFailures,
    survives: Math.min(toleratedNodeFailures, storageSurvives),
    haCapable: isCluster && expectedVotes >= 3 && toleratedNodeFailures >= 1,
    totalNics: nicSpeedsGbps.length,
    nicSpeedsGbps,
    slowestNicGbps: nicSpeedsGbps[0] ?? 0,
    fastestNicGbps: nicSpeedsGbps.at(-1) ?? 0,
    fastNicCount: nicSpeedsGbps.filter((s) => s >= 10).length,
    hasRedundantNics: nicSpeedsGbps.length >= 2,
    isHyperConverged: hasCeph(config),
    isFullMesh: fullMeshInEffect(config),
    hasBackup: hasBackup(config),
    usesPbs: usesPbs(config),
    usesVeeam: usesVeeam(config),
    usesOther: usesOther(config),
    onlyStorage: config.backup.solution === 'none' && hasBackup(config),
    ownJobs: usesVeeam(config) || usesOther(config),
  };
}

export function describeNics(config: ProjectConfig, locale: Locale = 'en'): string {
  const m = MESSAGES[locale];
  // Ports of one speed are one number, however many cards they are on.
  const counts = new Map<NicSpeed, number>();
  for (const g of config.network.nicGroups)
    counts.set(g.speed, (counts.get(g.speed) ?? 0) + g.count);
  return [...counts]
    .map(([speed, count]) => m.engine.network.nicGroup(count, m.common.num(NIC_SPEED_LABEL[speed])))
    .join(' + ');
}

/** RAM of the servers in GB: `256`, or `128–256` where they differ. */
export function ramSpan(config: ProjectConfig): string {
  const count = config.cluster.deployment === 'cluster' ? config.cluster.nodeCount : 1;
  const all = Array.from({ length: count }, (_, i) => nodeCompute(config, i + 1).ramPerNodeGb);
  const [least, most] = [Math.min(...all), Math.max(...all)];
  return least === most ? String(most) : `${least}–${most}`;
}

/** CPU and RAM of server `node`: its own, when it differs from the others (v1.35). */
export function nodeCompute(config: ProjectConfig, node: number) {
  const c = config.cluster.compute;
  const { coresPerSocket, socketsPerNode, ramPerNodeGb } = c.nodes?.[String(node)] ?? c;
  return { socketsPerNode, coresPerSocket, cores: coresPerSocket * socketsPerNode, ramPerNodeGb };
}

/** `nodeCompute` of every server of the plan. */
export const allCompute = (config: ProjectConfig) =>
  Array.from({ length: derive(config).nodeCount }, (_, i) => nodeCompute(config, i + 1));

/** Physical cores of one server, all CPUs together; 0 = not specified. */
export const coresPerServer = (config: ProjectConfig): number =>
  config.cluster.compute.coresPerSocket * config.cluster.compute.socketsPerNode;

/** The datastore on the Proxmox Backup Server; an imported cluster can have one of its own name. */
export const pbsStore = (config: ProjectConfig): string => config.backup.datastore ?? 'store1';
