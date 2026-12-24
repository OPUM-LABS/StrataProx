import { MESSAGES, type Messages } from '../i18n/messages.ts';
import type { Locale } from '../i18n/types.ts';
import { siteOf } from '../model/derive.ts';
import type { ProjectConfig, ZfsConfig } from '../model/schema.ts';
import { storageNodes } from '../model/extraStorage.ts';
import { cephCapacity, formatTb } from './cephCapacity.ts';

/**
 * Space of the main storage when it is not Ceph (see cephCapacity.ts for that): ZFS pools on
 * the servers from their disks, a SAN or NAS from the usable capacity its vendor states. Pure.
 */

/** Planning target for every storage: room for growth and snapshots, and ZFS slows down above. */
export const TARGET_FILL = 0.8;

/** Fewest disks each pool layout makes sense with. */
export const MIN_DISKS: Record<ZfsConfig['layout'], number> = { mirror: 2, raidz1: 3, raidz2: 4 };

/**
 * Share of the raw space VM disks can use. A mirror keeps half. With RAIDZ a VM disk is stored
 * in blocks of 16K (the default volblocksize), so on disks with 4K sectors each block needs its
 * own parity and padding: at most 2/3 is left, however many disks there are. (Files fare better.)
 */
export function zfsEfficiency(layout: ZfsConfig['layout'], disks: number): number {
  if (layout === 'mirror') return disks > 1 ? Math.floor(disks / 2) / disks : 0;
  const parity = layout === 'raidz1' ? 1 : 2;
  const data = disks - parity;
  if (data < 1) return 0;
  const sectors = 4; // 16K in 4K sectors
  const used = sectors + parity * Math.ceil(sectors / data);
  const padded = Math.ceil(used / (parity + 1)) * (parity + 1);
  return Math.min(sectors / padded, data / disks);
}

export interface StorageCapacity {
  kind: 'zfs' | 'local' | 'san' | 'nas';
  /** All disks together; null for a SAN or NAS, whose disks are the vendor's business. */
  rawTb: number | null;
  /** ZFS: what the pool of one server holds. */
  poolTb: number | null;
  /** ZFS on a cluster: every VM is stored a second time, on another server. */
  replicated: boolean;
  /** The copy of each VM stands in the other room, so each room holds all of them. */
  twoRooms?: true;
  /** Space for the VMs' data. */
  usableTb: number;
  recommendedTb: number;
  plannedTb: number | null;
  plannedFill: number | null;
}

const round = (n: number) => Math.round(n * 100) / 100;

/** The guests' data as planned for the main storage, in TB, or null. */
export function plannedDataTb(config: ProjectConfig): number | null {
  const { primary, ceph, plannedDataTb: other } = config.storage;
  const tb = primary === 'ceph' ? ceph.plannedDataTb : other;
  return tb > 0 ? tb : null;
}

/** Space of a main storage other than Ceph; null for Ceph, or when its size is not given. */
export function storageCapacity(config: ProjectConfig): StorageCapacity | null {
  const { primary, zfs, local, sharedCapacityTb, bootDisk } = config.storage;
  if (primary === 'ceph') return null;
  const of = (
    part: Pick<StorageCapacity, 'kind' | 'rawTb' | 'poolTb' | 'replicated' | 'twoRooms'>,
    usableTb: number,
  ): StorageCapacity | null => {
    if (usableTb <= 0) return null;
    const plannedTb = plannedDataTb(config);
    return {
      ...part,
      usableTb: round(usableTb),
      recommendedTb: round(usableTb * TARGET_FILL),
      plannedTb,
      plannedFill: plannedTb === null ? null : plannedTb / usableTb,
    };
  };
  const n = storageNodes(config).length;
  if (primary === 'local')
    return of({ kind: 'local', rawTb: null, poolTb: null, replicated: false }, local.sizeTb * n);
  if (primary !== 'zfs-replication')
    return of(
      {
        kind: primary === 'shared-block' ? 'san' : 'nas',
        rawTb: null,
        poolTb: null,
        replicated: false,
      },
      sharedCapacityTb,
    );
  const replicated = n > 1;
  const own = zfs.place === 'own';
  const rawPerServer = own
    ? zfs.disksPerNode * zfs.diskSizeTb
    : zfs.systemDiskTb * (bootDisk === 'single' ? 1 : 2);
  const poolTb = own
    ? rawPerServer * zfsEfficiency(zfs.layout, zfs.disksPerNode)
    : zfs.systemDiskTb;
  const inRoom = ([0, 1] as const).map(
    (site) => storageNodes(config).filter((node) => siteOf(config, node) === site).length,
  );
  // Over two rooms the copy of every VM stands in the other one, so each room holds all of them.
  const twoRooms = replicated && inRoom.every((count) => count > 0);
  return of(
    {
      ...{ kind: 'zfs', rawTb: round(rawPerServer * n), poolTb: round(poolTb), replicated },
      ...(twoRooms ? { twoRooms: true as const } : {}),
    },
    twoRooms ? poolTb * Math.min(...inRoom) : (poolTb * n) / (replicated ? 2 : 1),
  );
}

/** Usable and recommended space of the main storage, whatever it is; null when not given. */
export function mainSpace(
  config: ProjectConfig,
): Pick<StorageCapacity, 'usableTb' | 'recommendedTb' | 'plannedTb'> | null {
  return config.storage.primary === 'ceph' ? cephCapacity(config) : storageCapacity(config);
}

/** The main storage in words; a single server replicates to nobody. */
export const mainStorageLabel = (config: ProjectConfig, m: Messages): string =>
  config.storage.primary === 'zfs-replication' && config.cluster.deployment === 'standalone'
    ? m.common.labels.zfsAlone
    : m.common.labels.primaryStorage[config.storage.primary];

/** `4 × 1.92 TB SATA/SAS SSD per server, mirrors`, or that the VMs are on the boot disks. */
export function describeZfs(config: ProjectConfig, locale: Locale = 'en'): string {
  const m = MESSAGES[locale];
  const t = m.storage.capacity;
  const { zfs } = config.storage;
  return zfs.place === 'system'
    ? t.onBootDisks
    : t.pool(
        zfs.disksPerNode,
        m.common.num(formatTb(zfs.diskSizeTb)),
        m.common.labels.cephMedia[zfs.media],
        t.layouts[zfs.layout],
      );
}

/** `zpool create` for the pool of one server, with a placeholder per disk. */
export function zpoolCreate(zfs: ZfsConfig, pool: string): string {
  const disk = (i: number) => `/dev/disk/by-id/<DISK-${i + 1}>`;
  const disks = Array.from({ length: zfs.disksPerNode }, (_, i) => disk(i));
  const vdevs =
    zfs.layout === 'mirror'
      ? Array.from({ length: Math.floor(disks.length / 2) }, (_, i) =>
          ['mirror', disks[2 * i], disks[2 * i + 1]].join(' '),
        )
      : [[zfs.layout, ...disks].join(' ')];
  return `zpool create -o ashift=12 ${pool} \\\n  ${vdevs.join(' \\\n  ')}`;
}
