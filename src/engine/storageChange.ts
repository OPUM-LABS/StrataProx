import { hostName } from '../model/naming.ts';
import type { PrimaryStorage, ProjectConfig, StorageContent } from '../model/schema.ts';
import { holdsDisks, planStorages, storageNodes, type PlanStorage } from '../model/extraStorage.ts';
import { derive, isMetro } from '../model/derive.ts';
import { CEPH_FULL, osdLayout } from './cephCapacity.ts';
import { mainSpace, plannedDataTb } from './storageCapacity.ts';
import { changedWhereActive, fullMeshInEffect } from '../model/inactive.ts';

/**
 * The storage difference between a running cluster and its target, split into changes
 * (PLAN.md v1.10 item 2). Each change has a class: what happens to the guests' data while it
 * is carried out.
 */
export type StorageClass =
  /** Nothing moves: a storage option, or a storage added next to the others. */
  | 'settings'
  /** The data stays where it is but is rewritten: Ceph rebalances. */
  | 'rewrite'
  /** Guest disks move to other storage. */
  | 'move';

export type StorageChange =
  /** The primary storage type, e.g. ZFS replication to Ceph. */
  | { area: 'primary'; from: PrimaryStorage; to: PrimaryStorage }
  /** The protocol of the shared block storage (iSCSI, FC). */
  | { area: 'blockProtocol'; from: string; to: string }
  /** The protocol of the shared file storage (NFS, SMB). */
  | { area: 'fileProtocol'; from: string; to: string }
  /** The number of paths to the SAN. */
  | { area: 'multipath'; from: number; to: number }
  /** The copies Ceph keeps of every object. */
  | { area: 'replicas'; from: number; to: number }
  /** OSDs added, removed or replaced on these servers (planned since v1.8). */
  | { area: 'osds'; hosts: string[] }
  /** One SAN array becomes a mirrored pair, or the pair one array (v1.12 item 6). */
  | { area: 'mirror'; to: 'metro' | 'single' }
  /** An extra storage added or removed (v1.13 item 6), by its storage ID. */
  | {
      area: 'extra';
      op: 'add' | 'remove';
      id: string;
      kind: PlanStorage['kind'];
      /** It holds disks of guests (VMs or containers). */
      disks: boolean;
    }
  /** What an extra storage holds. */
  | { area: 'extraContent'; id: string; from: StorageContent[]; to: StorageContent[] }
  /** The number of paths to an extra SAN. */
  | { area: 'extraPaths'; id: string; from: number; to: number };

/**
 * Whether the data fits where it goes, with Ceph's margins: `ok` up to the recommended fill
 * (room to lose a server or disk and still heal), `over` above it. `unknown` when the amount
 * of data is not given, or the target's space is not something StrataProx models.
 */
export type SpaceCheck =
  | { state: 'ok' | 'over'; dataTb: number; safeTb: number; usableTb: number; full: boolean }
  | { state: 'unknown'; reason: 'noData' | 'notModelled' };

export interface ClassifiedStorageChange {
  change: StorageChange;
  class: StorageClass;
  /** For changes that move or rewrite data. */
  space?: SpaceCheck;
}

/** Storage differences StrataProx does not plan, each with its reason. */
export type UnplannedStorage =
  'storageNetwork' | 'sanMirror' | 'extraReplaced' | 'storageServers' | 'zfsDisks' | 'localDisks';

export interface StorageDiff {
  changes: ClassifiedStorageChange[];
  unplanned: UnplannedStorage[];
}

export function classOf(change: StorageChange): StorageClass {
  switch (change.area) {
    case 'multipath':
    case 'mirror':
    case 'extraContent':
    case 'extraPaths':
      return 'settings';
    case 'extra':
      // Taking away a storage with guest disks moves them first; anything else moves nothing.
      return change.op === 'remove' && change.disks ? 'move' : 'settings';
    case 'replicas':
    case 'osds':
      return 'rewrite';
    case 'primary':
    case 'blockProtocol':
    case 'fileProtocol':
      return 'move';
  }
}

const nodes = (c: ProjectConfig) => (c.cluster.deployment === 'cluster' ? c.cluster.nodeCount : 1);

/** The guests' data: what the target plans, else what the cluster today was planned with. */
function dataTb(before: ProjectConfig, after: ProjectConfig): number | null {
  return plannedDataTb(after) ?? plannedDataTb(before);
}

/**
 * Space where the data ends up, when its size is in the plan; during a move the old copy
 * is kept until the guest is checked (decision (b) of v1.10), so the peak on the new storage
 * is the whole data and the old storage does not grow.
 */
export function spaceCheck(before: ProjectConfig, after: ProjectConfig): SpaceCheck {
  const cap = mainSpace(after);
  if (!cap) return { state: 'unknown', reason: 'notModelled' };
  const data = dataTb(before, after);
  if (data === null) return { state: 'unknown', reason: 'noData' };
  return {
    state: data <= cap.recommendedTb + 1e-9 ? 'ok' : 'over',
    dataTb: data,
    safeTb: cap.recommendedTb,
    usableTb: cap.usableTb,
    full: after.storage.primary === 'ceph' && data > cap.usableTb * CEPH_FULL,
  };
}

export function diffStorage(before: ProjectConfig, after: ProjectConfig): StorageDiff {
  const b = before.storage;
  const a = after.storage;
  const changes: StorageChange[] = [];
  const unplanned: UnplannedStorage[] = [];

  if (b.primary !== a.primary) changes.push({ area: 'primary', from: b.primary, to: a.primary });
  else if (a.primary === 'shared-block') {
    if (b.sharedBlockProtocol !== a.sharedBlockProtocol)
      changes.push({
        area: 'blockProtocol',
        from: b.sharedBlockProtocol,
        to: a.sharedBlockProtocol,
      });
  } else if (a.primary === 'shared-file' && b.sharedFileProtocol !== a.sharedFileProtocol)
    changes.push({ area: 'fileProtocol', from: b.sharedFileProtocol, to: a.sharedFileProtocol });
  if (
    a.primary === 'shared-block' &&
    b.primary === 'shared-block' &&
    b.multipathPaths !== a.multipathPaths
  )
    changes.push({ area: 'multipath', from: b.multipathPaths, to: a.multipathPaths });

  if (b.primary === 'ceph' && a.primary === 'ceph') {
    if (b.ceph.replicas !== a.ceph.replicas)
      changes.push({ area: 'replicas', from: b.ceph.replicas, to: a.ceph.replicas });
    const kept = Math.min(nodes(before), nodes(after));
    const hosts: string[] = [];
    for (let n = 1; n <= kept; n++)
      if (JSON.stringify(osdLayout(before, n)) !== JSON.stringify(osdLayout(after, n)))
        hosts.push(hostName(after, n));
    if (hosts.length) changes.push({ area: 'osds', hosts });
  }

  // Another pool under the same VMs; the size of the boot disks is only a number to plan with.
  const pool = ({ storage: { zfs } }: ProjectConfig) =>
    zfs.place === 'system' ? 'system' : JSON.stringify({ ...zfs, systemDiskTb: 0 });
  if (
    b.primary === 'zfs-replication' &&
    a.primary === 'zfs-replication' &&
    pool(before) !== pool(after)
  )
    unplanned.push('zfsDisks');
  if (
    b.primary === 'local' &&
    a.primary === 'local' &&
    (b.local.type !== a.local.type || b.local.place !== a.local.place)
  )
    unplanned.push('localDisks');

  // The storage network's cabling: a separate network or a full mesh moves storage traffic.
  if (
    changedWhereActive(before, after, 'storage.dedicatedStorageNetwork') ||
    changedWhereActive(before, after, 'storage.storageTopology') ||
    (fullMeshInEffect(before) && fullMeshInEffect(after) && b.meshMode !== a.meshMode)
  )
    unplanned.push('storageNetwork');
  // One array ↔ a mirrored pair on the same protocol (a new protocol is a new storage, set
  // up with its pair). Another mirroring feature means other arrays: not planned.
  if (
    b.primary === 'shared-block' &&
    a.primary === 'shared-block' &&
    b.sharedBlockProtocol === a.sharedBlockProtocol
  ) {
    const was = isMetro(b);
    const is = isMetro(a);
    if (was !== is) changes.push({ area: 'mirror', to: is ? 'metro' : 'single' });
    else if (is && b.sanMirror.vendor !== a.sanMirror.vendor) unplanned.push('sanMirror');
  }

  extraChanges(before, after, changes, unplanned);
  // The same storage on other servers. Servers that come or go are another change.
  const placed = planStorages(after).some((p) => {
    const old = planStorages(before).find((x) => x.id === p.id && x.kind === p.kind);
    if (!old || (!old.nodes && !p.nodes)) return false;
    const both = Math.min(derive(before).nodeCount, derive(after).nodeCount);
    const at = (c: ProjectConfig, x: PlanStorage) =>
      storageNodes(c, x)
        .filter((n) => n <= both)
        .join();
    return at(before, old) !== at(after, p);
  });
  if (placed) unplanned.push('storageServers');

  return {
    changes: changes.map((change) => {
      const cls = classOf(change);
      return cls === 'settings'
        ? { change, class: cls }
        : {
            change,
            class: cls,
            space:
              change.area === 'extra'
                ? { state: 'unknown', reason: 'notModelled' }
                : spaceCheck(before, after),
          };
    }),
    unplanned,
  };
}

/**
 * Extra storages (v1.13 item 6), matched by storage ID: added, removed, or holding other
 * content or another number of SAN paths. The same ID on another kind or protocol is another
 * storage under an old name: not planned (remove it, then add the new one under its own ID).
 */
function extraChanges(
  before: ProjectConfig,
  after: ProjectConfig,
  changes: StorageChange[],
  unplanned: UnplannedStorage[],
) {
  const extras = (c: ProjectConfig) => planStorages(c).filter((p) => !p.main);
  const was = extras(before);
  const is = extras(after);
  for (const p of is) {
    const old = was.find((x) => x.id === p.id);
    if (!old) {
      changes.push({ area: 'extra', op: 'add', id: p.id, kind: p.kind, disks: holdsDisks(p) });
      continue;
    }
    const protocol = (x: PlanStorage) =>
      x.kind === 'shared-file' ? x.fileProtocol : x.kind === 'shared-block' ? x.blockProtocol : '';
    if (old.kind !== p.kind || protocol(old) !== protocol(p)) {
      if (!unplanned.includes('extraReplaced')) unplanned.push('extraReplaced');
      continue;
    }
    if (old.content.join() !== p.content.join())
      changes.push({ area: 'extraContent', id: p.id, from: old.content, to: p.content });
    if (p.kind === 'shared-block' && old.paths !== p.paths)
      changes.push({ area: 'extraPaths', id: p.id, from: old.paths, to: p.paths });
  }
  for (const p of was)
    if (!is.some((x) => x.id === p.id))
      changes.push({ area: 'extra', op: 'remove', id: p.id, kind: p.kind, disks: holdsDisks(p) });
}
