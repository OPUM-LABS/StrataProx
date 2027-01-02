// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import {
  cephStorage,
  isLocal,
  planStorages,
  storageDetails,
  storageNodes,
  type PlanStorage,
} from '../model/extraStorage.ts';
import type { ProjectConfig, SsdClass } from '../model/schema.ts';
import { cephCapacity } from './cephCapacity.ts';

/**
 * Wear of SSDs (v1.38). Without power-loss protection an SSD has to write every synchronous
 * write to flash at once; ZFS and Ceph make many of those. Nobody has to know the class: not
 * given means that nothing is said about it.
 */

/** Whether a storage is on SSDs of its own in the servers; where nobody said which, it may be. */
export function onOwnSsds(c: ProjectConfig, p: PlanStorage): boolean {
  if (p.kind === 'ceph') return cephCapacity(c).mediaUsed.some((m) => m !== 'hdd');
  if (p.kind !== 'zfs-replication' && !isLocal(p)) return false;
  const { place, disks, diskNodes } = storageDetails(c, p);
  if (place !== 'own') return false;
  if (!disks) return p.main || p.kind !== 'local-dir';
  return storageNodes(c, p).some((n) => (diskNodes[String(n)] ?? disks).media !== 'hdd');
}

/** The class of the SSDs of each storage that has some; undefined = nobody has said. */
const classes = (c: ProjectConfig): { p: PlanStorage; ssd: SsdClass | undefined }[] =>
  planStorages(c)
    .filter((p) => onOwnSsds(c, p))
    .map((p) => ({ p, ssd: storageDetails(c, p).ssd }));

export const asksDataSsd = (c: ProjectConfig): boolean => classes(c).length > 0;

/** One answer for all of them: consumer where one is, enterprise where all are. */
function dataClass(c: ProjectConfig): SsdClass | undefined {
  const all = classes(c).map((x) => x.ssd);
  if (all.includes('consumer')) return 'consumer';
  return all.length > 0 && all.every((x) => x === 'enterprise') ? 'enterprise' : undefined;
}

/** A boot kit brings its own disks. */
export const asksBootSsd = (c: ProjectConfig): boolean => c.storage.bootDisk !== 'hw-raid';

/** The classes that count: an answer to a question the plan no longer asks says nothing. */
export const ssdClasses = (c: ProjectConfig) => ({
  data: dataClass(c),
  boot: asksBootSsd(c) ? c.storage.bootSsd : undefined,
});

/** Ceph on consumer SSDs; undefined = the class is not given. */
export function consumerCeph(c: ProjectConfig): boolean | undefined {
  const p = cephStorage(c);
  if (!p || !onOwnSsds(c, p)) return false;
  const { ssd } = storageDetails(c, p);
  return ssd && ssd === 'consumer';
}

const onZfs = (p: PlanStorage) => p.kind === 'zfs-replication' || p.kind === 'local-zfs';

/** The VMs are on the installer's pool, on the boot disks. */
const guestsOnBoot = (c: ProjectConfig) =>
  planStorages(c).some((p) => onZfs(p) && storageDetails(c, p).place === 'system');

/** Pools with guests on consumer SSDs; undefined = a class is missing and none is known bad. */
export function consumerZfsPools(c: ProjectConfig): string[] | undefined {
  const { boot } = ssdClasses(c);
  const own = classes(c).filter(({ p }) => onZfs(p));
  const onBoot = guestsOnBoot(c) && asksBootSsd(c);
  const pools = [
    ...own.filter((x) => x.ssd === 'consumer').map((x) => x.p.id),
    ...(onBoot && boot === 'consumer' ? ['rpool'] : []),
  ];
  if (pools.length) return pools;
  return own.some((x) => !x.ssd) || (onBoot && !boot) ? undefined : [];
}

/** Every ZFS pool on consumer SSDs, the boot pool without guests included. */
export function consumerPools(c: ProjectConfig): string[] {
  const boot = c.storage.bootDisk === 'zfs-mirror' && ssdClasses(c).boot === 'consumer';
  return [...new Set([...(consumerZfsPools(c) ?? []), ...(boot ? ['rpool'] : [])])];
}

/** Any consumer SSD in the plan. */
export const hasConsumerSsd = (c: ProjectConfig): boolean =>
  Object.values(ssdClasses(c)).includes('consumer');
