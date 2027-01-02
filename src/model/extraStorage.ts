// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { sanPortSpeed, usesHba } from './derive.ts';
import {
  MAX_EXTRA_STORAGES,
  type DiskSet,
  type ExtraKind,
  type ExtraStorage,
  type PrimaryStorage,
  type ProjectConfig,
  type ServerRoom,
  type SsdClass,
  type StorageContent,
  type StorageUplink,
  type ZfsConfig,
} from './schema.ts';

/**
 * Extra storages next to the main one (PLAN.md v1.13 item 3): what each kind can hold, which
 * kinds a plan can add, new entries with a free ID, and ID problems. Pure.
 */

/**
 * Content each kind can hold in Proxmox VE: a NAS (NFS, SMB) or a directory holds everything; block storage
 * (LVM on a SAN, Ceph RBD, a ZFS pool, LVM-thin) holds disks of VMs and containers only.
 */
export const CONTENT_BY_KIND: Record<ExtraKind, readonly StorageContent[]> = {
  'shared-file': ['images', 'rootdir', 'iso', 'vztmpl', 'backup', 'snippets'],
  'shared-block': ['images', 'rootdir'],
  ceph: ['images', 'rootdir'],
  'local-zfs': ['images', 'rootdir'],
  'local-lvm': ['images', 'rootdir'],
  'local-dir': ['images', 'rootdir', 'iso', 'vztmpl', 'backup', 'snippets'],
};

const DEFAULT_CONTENT: Record<ExtraKind, StorageContent[]> = {
  'shared-file': ['iso', 'vztmpl', 'backup'],
  'shared-block': ['images', 'rootdir'],
  ceph: ['images', 'rootdir'],
  'local-zfs': ['images', 'rootdir'],
  'local-lvm': ['images', 'rootdir'],
  'local-dir': ['images', 'rootdir'],
};

const BASE_ID: Record<ExtraKind, string> = {
  'shared-file': 'nas',
  'shared-block': 'san2',
  ceph: 'ceph-vm',
  'local-zfs': 'scratch-zfs',
  'local-lvm': 'scratch-lvm',
  'local-dir': 'scratch-dir',
};

/** The pool and storage of ZFS on disks of its own; the installer's pool is `local-zfs`. */
export const ZFS_POOL = 'vm-zfs';

/** Local disks of their own as the main storage; on the boot disk it is the installer's. */
export const LOCAL_ID = { 'lvm-thin': 'vm-lvm', dir: 'vm-dir' } as const;

/** What the installer makes on the boot disks: its name there is fixed. */
export const SYSTEM_ID: Record<LocalKind, string> = {
  'local-zfs': 'local-zfs',
  'local-lvm': 'local-lvm',
  'local-dir': 'local',
};

/** IDs the installer, the main storage and the backup server already use. */
export function reservedIds(config: ProjectConfig): string[] {
  const { storage } = config;
  const main = mainStorageId(config);
  const own = [
    main,
    // With iSCSI, the connection to the SAN is an entry of its own.
    ...(storage.primary === 'shared-block' && storage.sharedBlockProtocol === 'iscsi'
      ? [iscsiId(main)]
      : []),
  ];
  const pbs = config.backup.solution.includes('pbs')
    ? ['pbs1', config.backup.pbsStorage ?? 'pbs1']
    : [];
  return [...Object.values(SYSTEM_ID), ...own, ...pbs];
}

/** The iSCSI connection below a SAN's storage, in Proxmox VE. */
export const iscsiId = (id: string): string => (id === MAIN_ID['shared-block'] ? 'san-iscsi' : `${id}-iscsi`); // prettier-ignore
/** The volume group on a SAN. */
export const sanVolumeGroup = (id: string): string =>
  id === MAIN_ID['shared-block'] ? 'vg-san' : `vg-${id}`;
/** The folder or share of a NAS, as far as the design suggests one. */
export const nasShare = (id: string): string => (id === MAIN_ID['shared-file'] ? 'pve' : id);

/** Why a kind cannot be added (or chosen for entry `index`), or null. */
export function kindBlocked(
  config: ProjectConfig,
  kind: ExtraKind,
  index?: number,
): 'oneCeph' | 'cephCluster' | null {
  if (kind !== 'ceph') return null;
  if (
    config.storage.primary === 'ceph' ||
    config.storage.extra.some((e, i) => i !== index && e.kind === 'ceph')
  )
    return 'oneCeph';
  if (config.cluster.deployment !== 'cluster') return 'cephCluster';
  return null;
}

/** The first SAN beside another kind of storage is no second one. */
const baseId = (config: ProjectConfig, kind: ExtraKind): string =>
  kind === 'shared-block' && config.storage.primary !== 'shared-block' ? 'san' : BASE_ID[kind];

/** A free ID from a base: `nas`, then `nas-2`, `nas-3`, … (entry `skip` does not count). */
function freeId(config: ProjectConfig, base: string, skip?: number): string {
  const taken = new Set([
    ...reservedIds(config),
    ...config.storage.extra.filter((_, i) => i !== skip).map((e) => e.id),
  ]);
  if (!taken.has(base)) return base;
  for (let i = 2; ; i++) if (!taken.has(`${base}-${i}`)) return `${base}-${i}`;
}

/** A new extra storage of a kind, with a free ID and the content it usually holds. */
export function newExtraStorage(config: ProjectConfig, kind: ExtraKind): ExtraStorage {
  return {
    id: freeId(config, baseId(config, kind)),
    kind,
    fileProtocol: 'nfs',
    blockProtocol: 'iscsi',
    sanPortSpeed: '32G',
    multipathPaths: 2,
    content: [...DEFAULT_CONTENT[kind]],
    room: 'a',
    addresses: [],
  };
}

/** Whether an ID is one this module gave the kind (`nas`, `nas-2`, …), not the user's own. */
const autoId = (id: string, kind: ExtraKind) =>
  id === BASE_ID[kind] ||
  (kind === 'shared-block' && /^san(-\d+)?$/.test(id)) ||
  new RegExp(`^${BASE_ID[kind]}-\\d+$`).test(id);

/**
 * Entry `index` as another kind: content it cannot hold is dropped (the defaults when nothing
 * is left), an ID it was given follows the kind, the rest stays for a switch back.
 */
export function changeKind(config: ProjectConfig, index: number, kind: ExtraKind): ExtraStorage {
  const entry = config.storage.extra[index]!;
  const content = entry.content.filter((c) => CONTENT_BY_KIND[kind].includes(c));
  return {
    ...entry,
    kind,
    id: autoId(entry.id, entry.kind) ? freeId(config, baseId(config, kind), index) : entry.id,
    content: content.length ? content : [...DEFAULT_CONTENT[kind]],
  };
}

/** A new SAN protocol, with a port speed it offers when it uses HBAs. */
export function changeBlockProtocol(
  entry: ExtraStorage,
  blockProtocol: ExtraStorage['blockProtocol'],
): ExtraStorage {
  if (!usesHba(blockProtocol)) return { ...entry, blockProtocol };
  const speed = sanPortSpeed({
    sharedBlockProtocol: blockProtocol,
    sanPortSpeed: entry.sanPortSpeed,
  });
  return { ...entry, blockProtocol, sanPortSpeed: speed!.speed };
}

/** The content an entry really holds: what its kind can hold, in the usual order. */
export const contentOf = (entry: ExtraStorage): StorageContent[] =>
  CONTENT_BY_KIND[entry.kind].filter((c) => entry.content.includes(c));

/** What is wrong with entry `index`'s ID, or null. */
export function idProblem(config: ProjectConfig, index: number): 'reserved' | 'duplicate' | null {
  const entry = config.storage.extra[index];
  if (!entry) return null;
  const { id } = entry;
  // The installer's own storage has the installer's name.
  if (entry.place === 'system' && isLocal(entry) && id === SYSTEM_ID[entry.kind])
    return mainStorageId(config) === id ? 'duplicate' : null;
  if (reservedIds(config).includes(id)) return 'reserved';
  if (config.storage.extra.some((e, i) => i < index && e.id === id)) return 'duplicate';
  return null;
}

export const canAddExtra = (config: ProjectConfig) =>
  config.storage.extra.length < MAX_EXTRA_STORAGES;

/**
 * Every storage of the plan, the main one first, in one shape (v1.13 item 4), so the network,
 * the ports, the parts and the drawings ask what any storage needs. An extra storage that is
 * not possible (a second Ceph, Ceph on a single server) is left out; a finding says so.
 */
export type LocalKind = 'local-zfs' | 'local-lvm' | 'local-dir';
export interface PlanStorage {
  id: string;
  main: boolean;
  /** Index in `storage.extra`, for an extra storage. */
  index?: number;
  kind: Exclude<PrimaryStorage, 'local'> | LocalKind;
  fileProtocol: 'nfs' | 'smb';
  blockProtocol: ExtraStorage['blockProtocol'];
  sanPortSpeed: ExtraStorage['sanPortSpeed'];
  paths: number;
  content: StorageContent[];
  /** Its addresses: one for a NAS, one per portal for a SAN; '' or missing = not decided. */
  addresses: string[];
  /** Servers it exists on (1-based), for a storage in the servers that some lack. */
  nodes?: number[];
}

const MAIN_ID: Record<ProjectConfig['storage']['primary'], string> = {
  ceph: 'vm-pool',
  'shared-block': 'san-lvm',
  'shared-file': 'nas-vm',
  'zfs-replication': 'local-zfs',
  local: 'local-lvm',
};

/** The main storage's ID in Proxmox VE. */
export const mainStorageId = ({ storage }: ProjectConfig): string =>
  storage.mainName?.primary === storage.primary
    ? storage.mainName.id
    : storage.primary === 'zfs-replication' && storage.zfs.place === 'own'
      ? ZFS_POOL
      : storage.primary === 'local'
        ? storage.local.place === 'own'
          ? LOCAL_ID[storage.local.type]
          : storage.local.type === 'dir'
            ? 'local'
            : 'local-lvm'
        : MAIN_ID[storage.primary];

const nodeCountOf = ({ cluster }: ProjectConfig) =>
  cluster.deployment === 'cluster' ? cluster.nodeCount : 1;

/** Keeps a list of servers only when it says something: some of those the plan has. */
function on(config: ProjectConfig, nodes: number[] | undefined): Pick<PlanStorage, 'nodes'> {
  const count = nodeCountOf(config);
  const there = [...new Set(nodes ?? [])].filter((n) => n <= count).sort((a, b) => a - b);
  return there.length > 0 && there.length < count ? { nodes: there } : {};
}

/** The servers (1-based) a storage exists on; all of them for a shared one. */
export const storageNodes = (
  config: ProjectConfig,
  p: Pick<PlanStorage, 'nodes'> = planStorages(config)[0]!,
): number[] => p.nodes ?? Array.from({ length: nodeCountOf(config) }, (_, i) => i + 1);

export function planStorages(config: ProjectConfig): PlanStorage[] {
  const s = config.storage;
  const main: PlanStorage = {
    id: mainStorageId(config),
    main: true,
    kind: s.primary !== 'local' ? s.primary : s.local.type === 'dir' ? 'local-dir' : 'local-lvm',
    fileProtocol: s.sharedFileProtocol,
    blockProtocol: s.sharedBlockProtocol,
    sanPortSpeed: s.sanPortSpeed,
    paths: s.multipathPaths,
    content: mainContent(config),
    addresses: s.sharedAddresses,
    ...(s.primary === 'local' || s.primary === 'zfs-replication' ? on(config, s.mainNodes) : {}),
  };
  const extra = s.extra.flatMap((e, index): PlanStorage[] =>
    kindBlocked(config, e.kind, index)
      ? []
      : [
          {
            id: e.id,
            main: false,
            index,
            kind: e.kind,
            fileProtocol: e.fileProtocol,
            blockProtocol: e.blockProtocol,
            sanPortSpeed: e.sanPortSpeed,
            paths: e.multipathPaths,
            content: contentOf(e),
            addresses: e.addresses,
            ...(isLocal(e) ? on(config, e.nodes) : {}),
          },
        ],
  );
  return [main, ...extra];
}

/** What the storage of new VMs holds. */
export function mainContent({ storage: s }: ProjectConfig): StorageContent[] {
  const all = CONTENT_BY_KIND[s.primary === 'local' ? (s.local.type === 'dir' ? 'local-dir' : 'local-lvm') : s.primary === 'zfs-replication' ? 'local-zfs' : s.primary]; // prettier-ignore
  const held = all.filter((c) => s.mainContent?.includes(c));
  return held.length > 0 ? held : ['images', 'rootdir'];
}

/** What the design says about one storage, wherever the project file keeps it. */
export interface StorageDetails {
  /** On the servers' disks: disks of their own, or the boot disks. */
  place: 'own' | 'system';
  layout: ZfsConfig['layout'];
  /** What each server gives it; null = not given, or it is not on disks of the servers. */
  disks: DiskSet | null;
  /** Servers whose disks differ. */
  diskNodes: Record<string, DiskSet>;
  /** SAN or NAS: usable; on the boot disks: of one server (ZFS: one disk). 0 = not given. */
  sizeTb: number;
  /** SAN or NAS: the disks in it, as somebody noted them; '' = nobody did. */
  arrayDisks: string;
  /** Data it has to hold; 0 = not given. */
  dataTb: number;
  ssd: SsdClass | undefined;
  uplink: StorageUplink;
  room: ServerRoom;
}

export function storageDetails(config: ProjectConfig, p: PlanStorage): StorageDetails {
  const s = config.storage;
  const shared: StorageUplink = { dual: s.sharedDualUplink, pick: s.sharedUplink };
  const e = p.index === undefined ? undefined : s.extra[p.index];
  const base = {
    arrayDisks:
      p.kind === 'shared-file' || p.kind === 'shared-block' ? ((e ?? s).arrayDisks ?? '') : '',
    ssd: e?.ssd ?? s.dataSsd,
    uplink: e?.uplink ?? shared,
    room: e ? e.room : config.rooms.storage,
  };
  if (p.kind === 'ceph') {
    const { ceph } = s;
    const nodes = Object.entries(ceph.nodes ?? {});
    return {
      ...base,
      ...{ place: 'own', layout: 'mirror', sizeTb: 0, dataTb: ceph.plannedDataTb },
      disks: { disks: ceph.osdsPerNode, sizeTb: ceph.osdSizeTb, media: ceph.media },
      diskNodes: Object.fromEntries(
        nodes.map(([k, o]) => [k, { disks: o.osdsPerNode, sizeTb: o.osdSizeTb, media: o.media }]),
      ),
    };
  }
  if (e) {
    const onDisks = isLocal(p);
    const place = (onDisks && e.place) || 'own';
    return {
      ...base,
      place,
      layout: e.layout ?? 'mirror',
      disks: (onDisks && place === 'own' && e.disks) || null,
      diskNodes: (onDisks && place === 'own' && e.disks && e.diskNodes) || {},
      sizeTb: e.sizeTb ?? 0,
      dataTb: e.dataTb ?? 0,
    };
  }
  if (p.kind === 'zfs-replication') {
    const { zfs } = s;
    const own = zfs.place === 'own';
    return {
      ...base,
      ...{ place: zfs.place, layout: zfs.layout, dataTb: s.plannedDataTb },
      disks: own ? { disks: zfs.disksPerNode, sizeTb: zfs.diskSizeTb, media: zfs.media } : null,
      diskNodes: (own && zfs.nodes) || {},
      sizeTb: own ? 0 : zfs.systemDiskTb,
    };
  }
  if (isLocal(p)) {
    const { local } = s;
    const own = local.place === 'own' && local.sizeTb > 0;
    return {
      ...base,
      ...{ place: local.place, layout: 'mirror', dataTb: s.plannedDataTb, sizeTb: local.sizeTb },
      disks: own ? { disks: 1, sizeTb: Math.max(0.1, local.sizeTb), media: local.media ?? 'ssd' } : null, // prettier-ignore
      diskNodes: (own && local.nodes) || {},
    };
  }
  return {
    ...base,
    ...{ place: 'own', layout: 'mirror', disks: null, diskNodes: {} },
    ...{ sizeTb: s.sharedCapacityTb, dataTb: s.plannedDataTb },
  };
}

/**
 * Size of one boot disk in GB, 0 = not given. With guests on ZFS on them it is asked with that
 * storage (`on`).
 */
export function bootDiskGb(config: ProjectConfig): { gb: number; on: PlanStorage | null } {
  const on =
    planStorages(config).find(
      (p) =>
        (p.kind === 'zfs-replication' || p.kind === 'local-zfs') &&
        storageDetails(config, p).place === 'system',
    ) ?? null;
  // Guests on the system disks: the size of that storage is theirs, where it is known.
  const gb = (on && storageDetails(config, on).sizeTb * 1000) || config.storage.bootDiskGb;
  return { gb: Math.round(gb), on };
}

/** Its disks in one server; null = none there, or nobody has said which. */
export function disksOn(config: ProjectConfig, p: PlanStorage, node: number): DiskSet | null {
  if (!storageNodes(config, p).includes(node)) return null;
  const { disks, diskNodes } = storageDetails(config, p);
  return disks && (diskNodes[String(node)] ?? disks);
}

/**
 * Whether the guests' ZFS disks are copied to another server. A plan does it; of a cluster that
 * was read it may not be known, or not be so.
 */
export function zfsReplication(config: ProjectConfig): 'yes' | 'no' | 'unknown' {
  const { replicated } = config.storage.zfs;
  // With the storage in one of several servers there is none it could be copied to.
  if (nodeCountOf(config) > 1 && storageNodes(config).length === 1) return 'no';
  if (replicated !== undefined) return replicated ? 'yes' : 'no';
  return config.meta.running && config.meta.unread?.includes('read.replication')
    ? 'unknown'
    : 'yes';
}

/**
 * Where the disks on a storage are when their server is gone: every server reaches them, another
 * one has a copy, they were only there, or nobody knows. Only the first two let a guest start again.
 */
export function afterLoss(
  config: ProjectConfig,
  p: Pick<PlanStorage, 'kind'>,
): 'reached' | 'copied' | 'gone' | 'unknown' {
  if (isLocal(p)) return 'gone';
  if (p.kind !== 'zfs-replication') return 'reached';
  return ({ yes: 'copied', no: 'gone', unknown: 'unknown' } as const)[zfsReplication(config)];
}

/** The guests' disks are only on the server they run on. */
export const disksStay = (config: ProjectConfig): boolean =>
  config.storage.primary === 'local' ||
  (config.storage.primary === 'zfs-replication' && zfsReplication(config) === 'no');

/** Whether the plan runs Ceph, as its main storage or as an extra one. */
export const hasCeph = (config: ProjectConfig): boolean =>
  planStorages(config).some((p) => p.kind === 'ceph');

/** A storage reached over the Ethernet storage network: a NAS, or a SAN on iSCSI or NVMe/TCP/RoCE. */
export const onEthernet = (p: PlanStorage): boolean =>
  p.kind === 'shared-file' || (p.kind === 'shared-block' && !usesHba(p.blockProtocol));

/** A SAN on HBAs of its own (FC, SAS, NVMe/FC). */
export const onHba = (p: PlanStorage): boolean =>
  p.kind === 'shared-block' && usesHba(p.blockProtocol);

/** The plan's Ceph storage, main or extra (its ID is the pool's name), or undefined. */
export const cephStorage = (config: ProjectConfig): PlanStorage | undefined =>
  planStorages(config).find((p) => p.kind === 'ceph');

/** The name of the Ceph pool: that of its storage, unless a cluster that was read has another. */
export const cephPoolName = (config: ProjectConfig): string | null =>
  config.storage.ceph.pool ?? cephStorage(config)?.id ?? null;

/** A storage on the servers' own disks without copies: local ZFS, LVM-thin or a directory. */
export const isLocal = <T extends { kind: string }>(p: T): p is T & { kind: LocalKind } =>
  p.kind === 'local-zfs' || p.kind === 'local-lvm' || p.kind === 'local-dir';

/** Whether a storage holds disks of guests (VMs or containers). */
export const holdsDisks = (p: Pick<PlanStorage, 'content'>): boolean =>
  p.content.includes('images') || p.content.includes('rootdir');
