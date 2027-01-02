// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import type { Guest } from '../model/guests.ts';
import { hostName } from '../model/naming.ts';
import type { PrimaryStorage, ProjectConfig, StorageContent } from '../model/schema.ts';
import {
  disksOn,
  holdsDisks,
  isLocal,
  planStorages,
  storageDetails,
  storageNodes,
  zfsReplication,
  type PlanStorage,
  type StorageDetails,
} from '../model/extraStorage.ts';
import { kindOf, withMain } from '../model/storageEdit.ts';
import { derive, isMetro } from '../model/derive.ts';
import { CEPH_FULL, osdLayout } from './cephCapacity.ts';
import { dataSaid, mainSpace, plannedDataTb } from './storageCapacity.ts';
import {
  changedWhereActive,
  fullMeshInEffect,
  pathedSans,
  twoStorageNetworks,
} from '../model/inactive.ts';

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
  /** Whether the guests on ZFS are copied to another server. */
  | { area: 'copies'; on: boolean }
  /** Another storage is the one of new VMs; both are there before and after. */
  | { area: 'mark'; from: string; to: string }
  /** The number of paths to an extra SAN. */
  | { area: 'extraPaths'; id: string; from: number; to: number }
  /** The same pool on larger disks, swapped one after the other; `nodes`: the servers it is on. */
  | { area: 'grow'; id: string; nodes: number[]; disks: number; from: number; to: number }
  /** The same storage on more servers: their own disks for it, set up there. */
  | { area: 'spread'; id: string; nodes: number[]; hosts: string[] };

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
  | 'storageNetwork'
  | 'sanMirror'
  | 'extraReplaced'
  | 'storageRenamed'
  | 'storageServers'
  | 'zfsDisks'
  | 'localDisks';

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
    case 'spread':
    case 'mark':
    case 'copies':
      return 'settings';
    case 'extra':
      // Taking away a storage with guest disks moves them first; anything else moves nothing.
      return change.op === 'remove' && change.disks ? 'move' : 'settings';
    // `grow`: each disk of the pool is swapped, and ZFS writes it full again.
    case 'replicas':
    case 'grow':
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
  // What nobody has entered the guests themselves say, as the line “Planned data” above it does.
  return dataSaid(after, plannedDataTb(after) ?? plannedDataTb(before), true)?.tb ?? null;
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

/**
 * Both designs with the same storage as the one of new VMs, as far as it is there in both. Which
 * one that is means nothing to Proxmox VE: without this, choosing another one would look as if
 * the old one had to go and the new one had to be set up.
 */
export function sameMain(
  before: ProjectConfig,
  after: ProjectConfig,
): { before: ProjectConfig; after: ProjectConfig; mark: { from: string; to: string } | null } {
  const was = planStorages(before)[0]!;
  const is = planStorages(after)[0]!;
  if (was.id === is.id) return { before, after, mark: null };
  const at = (c: ProjectConfig, main: PlanStorage) =>
    planStorages(c).find((p) => !p.main && p.id === main.id && kindOf(p) === kindOf(main))?.index;
  const mark = { from: was.id, to: is.id };
  const kept = at(after, was);
  // A mirrored pair of SANs is only known as the storage of new VMs: it stays there.
  if (kept !== undefined && !isMetro(after.storage))
    return { before, after: withMain(after, kept, { force: true, inUse: true }), mark };
  const known = at(before, is);
  return known !== undefined && !isMetro(before.storage)
    ? { before: withMain(before, known, { force: true, inUse: true }), after, mark }
    : { before, after, mark: null };
}

const protocolOf = (p: PlanStorage) =>
  p.kind === 'shared-file' ? p.fileProtocol : p.kind === 'shared-block' ? p.blockProtocol : '';

/** Whether the storage new VMs went to stays, next to the new one: then nothing takes it away. */
export const mainStays = (before: ProjectConfig, after: ProjectConfig): boolean => {
  const was = planStorages(before)[0]!;
  return planStorages(after).some(
    (p) => p.id === was.id && kindOf(p) === kindOf(was) && protocolOf(p) === protocolOf(was),
  );
};

export function diffStorage(
  was: ProjectConfig,
  is: ProjectConfig,
  /** Those of the project: how much lies where. */
  guests: readonly Guest[] = [],
): StorageDiff {
  const { before, after, mark } = sameMain(was, is);
  const b = before.storage;
  const a = after.storage;
  const changes: StorageChange[] = mark ? [{ area: 'mark', ...mark }] : [];
  const unplanned: UnplannedStorage[] = [];
  const main = [planStorages(before)[0]!, planStorages(after)[0]!] as const;
  const details = [storageDetails(before, main[0]), storageDetails(after, main[1])] as const;
  if (main[0].kind === main[1].kind) {
    if (main[0].content.join() !== main[1].content.join())
      changes.push({ area: 'extraContent', id: main[1].id, from: main[0].content, to: main[1].content }); // prettier-ignore
    const copied = [before, after].map(
      (c) => c.cluster.deployment === 'cluster' && zfsReplication(c),
    );
    if (
      main[0].kind === 'zfs-replication' &&
      copied.every((x) => x === 'yes' || x === 'no') &&
      copied[0] !== copied[1]
    )
      // prettier-ignore
      changes.push({ area: 'copies', on: copied[1] === 'yes' });
    // On other disks it is another one anyway.
    if (main[0].id !== main[1].id && details[0].place === details[1].place)
      unplanned.push('storageRenamed');
  }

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
    zfs.place === 'system'
      ? 'system'
      : JSON.stringify({ ...zfs, systemDiskTb: 0, replicated: undefined });
  if (
    b.primary === 'zfs-replication' &&
    a.primary === 'zfs-replication' &&
    pool(before) !== pool(after)
  )
    unplanned.push('zfsDisks');
  if (
    b.primary === 'local' &&
    a.primary === 'local' &&
    (b.local.type !== a.local.type ||
      b.local.place !== a.local.place ||
      !sameDisks(details[0], details[1]))
  )
    unplanned.push('localDisks');

  // The storage network's cabling: a separate network or a full mesh moves storage traffic.
  if (
    changedWhereActive(before, after, 'storage.dedicatedStorageNetwork') ||
    changedWhereActive(before, after, 'storage.storageTopology') ||
    (pathedSans(before).length > 0 &&
      pathedSans(after).length > 0 &&
      twoStorageNetworks(before) !== twoStorageNetworks(after)) ||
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
  // The same storage on more servers: planned for disks of their own.
  const spread = new Set<string>();
  for (const p of planStorages(after)) {
    const old = planStorages(before).find((x) => x.id === p.id && x.kind === p.kind);
    // Without a list it is on every server: whoever joins sets it up with the rest.
    if (!old?.nodes || !(isLocal(p) || p.kind === 'local-zfs')) continue;
    if (storageDetails(after, p).place === 'system') continue;
    const [was, is] = [storageNodes(before, old), storageNodes(after, p)];
    const more = is.filter((n) => !was.includes(n));
    const both = Math.min(derive(before).nodeCount, derive(after).nodeCount);
    if (more.length === 0 || was.some((n) => n <= both && !is.includes(n))) continue;
    spread.add(p.id);
    changes.push({
      area: 'spread',
      id: p.id,
      nodes: more,
      hosts: more.map((n) => hostName(after, n)),
    });
  }
  // The same storage on other servers. Servers that come or go are another change.
  const placed = planStorages(after).some((p) => {
    const old = planStorages(before).find((x) => x.id === p.id && x.kind === p.kind);
    if (!old || spread.has(p.id) || (!old.nodes && !p.nodes)) return false;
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
                ? movedSpace(after, change.id, guests)
                : spaceCheck(before, after),
          };
    }),
    unplanned,
  };
}

/**
 * What lies on a storage that goes away moves to the one of new VMs: with what is planned there
 * already it has to fit. Without the guests nobody knows how much it is.
 */
function movedSpace(after: ProjectConfig, id: string, guests: readonly Guest[]): SpaceCheck {
  const gb = guests
    .flatMap((g) => [{ storage: g.storage, sizeGb: g.diskGb }, ...g.disks])
    .reduce((sum, d) => sum + (d.storage === id ? d.sizeGb : 0), 0);
  const cap = mainSpace(after);
  if (gb === 0 || !cap) return { state: 'unknown', reason: 'notModelled' };
  const data = gb / 1000 + (plannedDataTb(after) ?? 0);
  return {
    state: data <= cap.recommendedTb + 1e-9 ? 'ok' : 'over',
    ...{ dataTb: data, safeTb: cap.recommendedTb, usableTb: cap.usableTb },
    full: after.storage.primary === 'ceph' && data > cap.usableTb * CEPH_FULL,
  };
}

/** The same disks and layout, as far as both designs say them. */
const sameDisks = (a: StorageDetails, b: StorageDetails): boolean =>
  !a.disks ||
  !b.disks ||
  JSON.stringify([a.layout, a.disks, a.diskNodes]) ===
    JSON.stringify([b.layout, b.disks, b.diskNodes]);

/** Only larger disks in a pool that stands the loss of one: then each is swapped in its place. */
function growth(
  before: ProjectConfig,
  old: PlanStorage,
  after: ProjectConfig,
  p: PlanStorage,
): StorageChange | null {
  if (p.kind !== 'local-zfs' || old.kind !== 'local-zfs') return null;
  const [was, is] = [storageDetails(before, old), storageDetails(after, p)];
  if (was.place !== 'own' || is.place !== 'own' || was.layout !== is.layout) return null;
  const nodes = storageNodes(after, p);
  if (nodes.join() !== storageNodes(before, old).join()) return null;
  const pairs = nodes.map((n) => ({ n, a: disksOn(before, old, n), b: disksOn(after, p, n) }));
  const same = pairs.every(({ a, b }) => a && b && a.disks === b.disks && a.media === b.media && b.sizeTb >= a.sizeTb); // prettier-ignore
  const more = pairs.filter(({ a, b }) => a && b && b.sizeTb > a.sizeTb);
  const first = more[0];
  if (!same || !first || first.a!.disks < 2) return null;
  return { area: 'grow', id: p.id, nodes: more.map((x) => x.n), disks: first.a!.disks, from: first.a!.sizeTb, to: first.b!.sizeTb }; // prettier-ignore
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
  const old1 = planStorages(before)[0]!;
  for (const p of is) {
    const old = was.find((x) => x.id === p.id);
    // It was the one of new VMs until now, and is set up already.
    if (!old && p.id === old1.id && kindOf(p) === kindOf(old1)) continue;
    if (!old) {
      changes.push({ area: 'extra', op: 'add', id: p.id, kind: p.kind, disks: holdsDisks(p) });
      continue;
    }
    if (old.kind !== p.kind || protocolOf(old) !== protocolOf(p)) {
      if (!unplanned.includes('extraReplaced')) unplanned.push('extraReplaced');
      continue;
    }
    if (old.content.join() !== p.content.join())
      changes.push({ area: 'extraContent', id: p.id, from: old.content, to: p.content });
    const now = storageDetails(after, p);
    const then = storageDetails(before, old);
    // Its place or its disks; that somebody has said now which they are is no change.
    const grown = growth(before, old, after, p);
    if (grown) changes.push(grown);
    else if (isLocal(p) && (then.place !== now.place || !sameDisks(then, now))) {
      const what = p.kind === 'local-zfs' ? 'zfsDisks' : 'localDisks';
      if (!unplanned.includes(what)) unplanned.push(what);
    }
    if (p.kind === 'shared-block' && old.paths !== p.paths)
      changes.push({ area: 'extraPaths', id: p.id, from: old.paths, to: p.paths });
  }
  for (const p of was)
    if (!is.some((x) => x.id === p.id))
      changes.push({ area: 'extra', op: 'remove', id: p.id, kind: p.kind, disks: holdsDisks(p) });
}
