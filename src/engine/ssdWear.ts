import { hasCeph, planStorages, ZFS_POOL } from '../model/extraStorage.ts';
import type { ProjectConfig } from '../model/schema.ts';
import { cephCapacity } from './cephCapacity.ts';

/**
 * Wear of SSDs (v1.38). Without power-loss protection an SSD has to write every synchronous
 * write to flash at once; ZFS and Ceph make many of those. Nobody has to know the class: not
 * given means that nothing is said about it.
 */

/** Ceph disks that are SSDs. */
const cephSsd = (c: ProjectConfig) =>
  hasCeph(c) && cephCapacity(c).mediaUsed.some((m) => m !== 'hdd');

/** The main storage is ZFS on SSDs of its own. */
const zfsSsd = ({ storage: s }: ProjectConfig) =>
  s.primary === 'zfs-replication' && s.zfs.place === 'own' && s.zfs.media !== 'hdd';

const extraZfs = (c: ProjectConfig) =>
  planStorages(c).filter((p) => !p.main && p.kind === 'local-zfs');

/**
 * Which disks bring SSDs for the guests into the servers, next to the boot disks: the question
 * about their kind stands with the first of them, and counts for all.
 */
export function dataSsdPlace(c: ProjectConfig): 'main' | 'ceph' | 'extra' | null {
  const { primary, local } = c.storage;
  if (zfsSsd(c) || (primary === 'local' && local.place === 'own')) return 'main';
  if (cephSsd(c)) return 'ceph';
  return planStorages(c).some((p) => !p.main && (p.kind === 'local-zfs' || p.kind === 'local-lvm'))
    ? 'extra'
    : null;
}
export const asksDataSsd = (c: ProjectConfig): boolean => dataSsdPlace(c) !== null;

/** A boot kit brings its own disks. */
export const asksBootSsd = (c: ProjectConfig): boolean => c.storage.bootDisk !== 'hw-raid';

/** The classes that count: an answer to a question the plan no longer asks says nothing. */
export const ssdClasses = (c: ProjectConfig) => ({
  data: asksDataSsd(c) ? c.storage.dataSsd : undefined,
  boot: asksBootSsd(c) ? c.storage.bootSsd : undefined,
});

/** Ceph on consumer SSDs; undefined = the class is not given. */
export const consumerCeph = (c: ProjectConfig): boolean | undefined =>
  cephSsd(c) ? c.storage.dataSsd && c.storage.dataSsd === 'consumer' : false;

/** The VMs are on the installer's pool, on the boot disks. */
const guestsOnBoot = ({ storage: s }: ProjectConfig) =>
  s.primary === 'zfs-replication' && s.zfs.place === 'system';

/** Pools with guests on consumer SSDs; undefined = a class is missing and none is known bad. */
export function consumerZfsPools(c: ProjectConfig): string[] | undefined {
  const { data, boot } = ssdClasses(c);
  const own = [...(zfsSsd(c) ? [ZFS_POOL] : []), ...extraZfs(c).map((p) => p.id)];
  const onBoot = guestsOnBoot(c) && asksBootSsd(c);
  const pools = [
    ...(data === 'consumer' ? own : []),
    ...(onBoot && boot === 'consumer' ? ['rpool'] : []),
  ];
  if (pools.length) return pools;
  return (own.length > 0 && !data) || (onBoot && !boot) ? undefined : [];
}

/** Every ZFS pool on consumer SSDs, the boot pool without guests included. */
export function consumerPools(c: ProjectConfig): string[] {
  const boot = c.storage.bootDisk === 'zfs-mirror' && ssdClasses(c).boot === 'consumer';
  return [...new Set([...(consumerZfsPools(c) ?? []), ...(boot ? ['rpool'] : [])])];
}

/** Any consumer SSD in the plan. */
export const hasConsumerSsd = (c: ProjectConfig): boolean =>
  Object.values(ssdClasses(c)).includes('consumer');
