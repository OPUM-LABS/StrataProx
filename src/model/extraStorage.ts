import { sanPortSpeed, usesHba } from './derive.ts';
import {
  MAX_EXTRA_STORAGES,
  type ExtraKind,
  type ExtraStorage,
  type PrimaryStorage,
  type ProjectConfig,
  type StorageContent,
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

/** IDs the installer, the main storage and the backup server already use. */
export function reservedIds(config: ProjectConfig): string[] {
  const own: Record<ProjectConfig['storage']['primary'], string[]> = {
    ceph: ['vm-pool'],
    'shared-block': ['san-lvm', 'san-iscsi'],
    'shared-file': ['nas-vm'],
    'zfs-replication': [ZFS_POOL],
    local: Object.values(LOCAL_ID),
  };
  const pbs = config.backup.solution.includes('pbs') ? ['pbs1'] : [];
  return [
    'local',
    'local-lvm',
    'local-zfs',
    ...own[config.storage.primary],
    mainStorageId(config),
    ...pbs,
  ];
}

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
    id: freeId(config, BASE_ID[kind]),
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
  id === BASE_ID[kind] || new RegExp(`^${BASE_ID[kind]}-\\d+$`).test(id);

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
    id: autoId(entry.id, entry.kind) ? freeId(config, BASE_ID[kind], index) : entry.id,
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
  const id = config.storage.extra[index]?.id;
  if (id === undefined) return null;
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
    content: ['images', 'rootdir'],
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

/** Whether the plan runs Ceph, as its main storage or as an extra one. */
/**
 * Whether the guests' ZFS disks are copied to another server. A plan does it; of a cluster that
 * was read it may not be known, or not be so.
 */
export function zfsReplication(config: ProjectConfig): 'yes' | 'no' | 'unknown' {
  const { replicated } = config.storage.zfs;
  if (replicated !== undefined) return replicated ? 'yes' : 'no';
  return config.meta.running && config.meta.unread?.includes('read.replication')
    ? 'unknown'
    : 'yes';
}

/** The guests' disks are only on the server they run on. */
export const disksStay = (config: ProjectConfig): boolean =>
  config.storage.primary === 'local' ||
  (config.storage.primary === 'zfs-replication' && zfsReplication(config) === 'no');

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

/** A storage on the servers' own disks without copies: local ZFS, LVM-thin or a directory. */
export const isLocal = <T extends { kind: string }>(p: T): p is T & { kind: LocalKind } =>
  p.kind === 'local-zfs' || p.kind === 'local-lvm' || p.kind === 'local-dir';

/** Whether a storage holds disks of guests (VMs or containers). */
export const holdsDisks = (p: Pick<PlanStorage, 'content'>): boolean =>
  p.content.includes('images') || p.content.includes('rootdir');
