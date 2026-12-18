import type { PrimaryStorage, ProjectConfig } from '../model/schema.ts';
import { isMetro } from '../model/derive.ts';
import { CEPH_FULL, cephCapacity, osdLayout } from './cephCapacity.ts';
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
  | { area: 'mirror'; to: 'metro' | 'single' };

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
export type UnplannedStorage = 'storageNetwork' | 'sanMirror';

export interface StorageDiff {
  changes: ClassifiedStorageChange[];
  unplanned: UnplannedStorage[];
}

export function classOf(change: StorageChange): StorageClass {
  switch (change.area) {
    case 'multipath':
    case 'mirror':
      return 'settings';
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
  const tb = after.storage.ceph.plannedDataTb || before.storage.ceph.plannedDataTb;
  return tb > 0 ? tb : null;
}

/**
 * Space where the data ends up. Only Ceph's space is modelled; during a move the old copy
 * is kept until the guest is checked (decision (b) of v1.10), so the peak on the new storage
 * is the whole data and the old storage does not grow.
 */
export function spaceCheck(before: ProjectConfig, after: ProjectConfig): SpaceCheck {
  if (after.storage.primary !== 'ceph') return { state: 'unknown', reason: 'notModelled' };
  const data = dataTb(before, after);
  if (data === null) return { state: 'unknown', reason: 'noData' };
  const cap = cephCapacity(after);
  return {
    state: data <= cap.recommendedTb + 1e-9 ? 'ok' : 'over',
    dataTb: data,
    safeTb: cap.recommendedTb,
    usableTb: cap.usableTb,
    full: data > cap.usableTb * CEPH_FULL,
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
        hosts.push(`${after.network.addressing.nodeNamePrefix}${n}`);
    if (hosts.length) changes.push({ area: 'osds', hosts });
  }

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

  return {
    changes: changes.map((change) => {
      const cls = classOf(change);
      return cls === 'settings'
        ? { change, class: cls }
        : { change, class: cls, space: spaceCheck(before, after) };
    }),
    unplanned,
  };
}
