// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { MESSAGES, type Messages } from '../i18n/messages.ts';
import type { Locale } from '../i18n/types.ts';
import { siteOf } from '../model/derive.ts';
import { hostName } from '../model/naming.ts';
import type { DiskSet, ProjectConfig, ZfsConfig } from '../model/schema.ts';
import {
  disksOn,
  holdsDisks,
  planStorages,
  storageDetails,
  storageNodes,
  zfsReplication,
  type PlanStorage,
} from '../model/extraStorage.ts';
import { cephCapacity, formatTb, maxData } from './cephCapacity.ts';

/**
 * Space of a storage that is not Ceph (see cephCapacity.ts for that): ZFS pools on the servers
 * from their disks, a SAN or NAS from the usable capacity its vendor states. Pure.
 */

/** Planning target for every storage: room for growth and snapshots, and ZFS slows down above. */
export const TARGET_FILL = 0.8;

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
  /** ZFS: what the pool of one server holds; the smallest where they differ (`mixed`). */
  poolTb: number | null;
  mixed?: true;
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
const sum = (list: readonly number[]) => list.reduce((a, b) => a + b, 0);

/** The guests' data as planned for the main storage, in TB, or null. */
export function plannedDataTb(config: ProjectConfig): number | null {
  const { dataTb } = storageDetails(config, planStorages(config)[0]!);
  return dataTb > 0 ? dataTb : null;
}

/** The guests' data on all storages together, in TB, or null when none says it. */
export function guestsDataTb(config: ProjectConfig): number | null {
  const tb = sum(
    planStorages(config)
      .filter(holdsDisks)
      .map((p) => storageDetails(config, p).dataTb),
  );
  return tb > 0 ? round(tb) : null;
}

/** Space of a main storage other than Ceph; null for Ceph, or when its size is not given. */
export const storageCapacity = (config: ProjectConfig): StorageCapacity | null =>
  spaceOf(config, planStorages(config)[0]!);

/** Space of any storage other than Ceph; null for Ceph, or when its size is not given. */
export function spaceOf(config: ProjectConfig, p: PlanStorage): StorageCapacity | null {
  if (p.kind === 'ceph') return null;
  const s = storageDetails(config, p);
  const of = (
    part: Pick<StorageCapacity, 'kind' | 'rawTb' | 'poolTb' | 'replicated' | 'twoRooms'>,
    usableTb: number,
  ): StorageCapacity | null => {
    if (usableTb <= 0) return null;
    const plannedTb = s.dataTb > 0 ? s.dataTb : null;
    return {
      ...part,
      usableTb: round(usableTb),
      recommendedTb: round(usableTb * TARGET_FILL),
      plannedTb,
      plannedFill: plannedTb === null ? null : plannedTb / usableTb,
    };
  };
  const alone = { rawTb: null, poolTb: null, replicated: false };
  if (p.kind === 'shared-block' || p.kind === 'shared-file')
    return of({ ...alone, kind: p.kind === 'shared-block' ? 'san' : 'nas' }, s.sizeTb);
  const servers = storageNodes(config, p);
  const n = servers.length;
  const sets = servers.map((node) => disksOn(config, p, node));
  if (p.kind === 'local-lvm' || p.kind === 'local-dir')
    return of(
      { ...alone, kind: 'local' },
      s.disks ? sum(sets.map((d) => (d ? d.disks * d.sizeTb : 0))) : s.sizeTb * n,
    );
  const replicated = p.kind === 'zfs-replication' && n > 1 && zfsReplication(config) !== 'no';
  const own = s.place === 'own';
  if (own && !s.disks) return null;
  const raw = sets.map((d) =>
    own ? d!.disks * d!.sizeTb : s.sizeTb * (config.storage.bootDisk === 'single' ? 1 : 2),
  );
  const pools = sets.map((d, i) => (own ? raw[i]! * zfsEfficiency(s.layout, d!.disks) : s.sizeTb));
  const rooms = ([0, 1] as const).map((site) =>
    pools.filter((_, i) => siteOf(config, servers[i]!) === site),
  );
  // Over two rooms the copy of every VM stands in the other one, so each room holds all of them.
  const twoRooms = replicated && rooms.every((r) => r.length > 0);
  const same = pools.every((tb) => tb === pools[0]);
  return of(
    {
      ...{ kind: 'zfs', rawTb: round(sum(raw)), poolTb: round(Math.min(...pools)), replicated },
      ...(twoRooms ? { twoRooms: true as const } : {}),
      ...(same ? {} : { mixed: true as const }),
    },
    twoRooms
      ? Math.min(...rooms.map(sum))
      : // A copy never stands on the server of the original.
        replicated
        ? maxData(pools, 2)
        : sum(pools),
  );
}

/** What the ZFS pools of these servers hold together, in TB. */
export const poolsOn = (
  config: ProjectConfig,
  p: PlanStorage,
  servers: readonly number[],
): number =>
  sum(
    servers.map((node) => {
      const { place, layout, sizeTb } = storageDetails(config, p);
      if (place === 'system') return sizeTb;
      const d = disksOn(config, p, node);
      return d ? d.disks * d.sizeTb * zfsEfficiency(layout, d.disks) : 0;
    }),
  );

/** Usable and recommended space of any storage, Ceph too; null when it is not given. */
export const anySpace = (
  config: ProjectConfig,
  p: PlanStorage,
): Pick<StorageCapacity, 'usableTb' | 'recommendedTb' | 'plannedTb' | 'plannedFill'> | null =>
  p.kind === 'ceph' ? cephCapacity(config) : spaceOf(config, p);

/** Usable and recommended space of the main storage, whatever it is; null when not given. */
export function mainSpace(
  config: ProjectConfig,
): Pick<StorageCapacity, 'usableTb' | 'recommendedTb' | 'plannedTb'> | null {
  return config.storage.primary === 'ceph' ? cephCapacity(config) : storageCapacity(config);
}

/** The main storage in words; copies are only named where they are made. */
export const mainStorageLabel = (config: ProjectConfig, m: Messages): string =>
  config.storage.primary === 'zfs-replication' &&
  (config.cluster.deployment === 'standalone' || zfsReplication(config) !== 'yes')
    ? m.common.labels.zfsAlone
    : m.common.labels.primaryStorage[config.storage.primary];

/** `4 × 1.92 TB SATA/SAS SSD per server, mirrors`, or that the VMs are on the boot disks. */
export function describeZfs(
  config: ProjectConfig,
  locale: Locale = 'en',
  p: PlanStorage = planStorages(config)[0]!,
): string {
  const m = MESSAGES[locale];
  const t = m.storage.capacity;
  const { place, layout, disks } = storageDetails(config, p);
  if (place === 'system' || !disks) return t.onBootDisks;
  const usual = t.pool(
    disks.disks,
    m.common.num(formatTb(disks.sizeTb)),
    m.common.labels.cephMedia[disks.media],
    t.layouts[layout],
    // Of a pool on one server only, “per server” would be wrong.
    config.cluster.nodeCount > 1 && storageNodes(config, p).length === 1,
  );
  const others = storageNodes(config, p).filter((n) => !sameDisks(disksOn(config, p, n), disks));
  return others.length === 0
    ? usual
    : [
        usual,
        ...others.map((n) => `${hostName(config, n)}: ${describeDisks(disksOn(config, p, n)!, locale)}`), // prettier-ignore
      ].join('; ');
}

const sameDisks = (a: DiskSet | null, b: DiskSet | null) =>
  a?.disks === b?.disks && a?.sizeTb === b?.sizeTb && a?.media === b?.media;

/** `4 × 1.92 TB SATA/SAS SSD`. */
export function describeDisks(d: DiskSet, locale: Locale = 'en'): string {
  const m = MESSAGES[locale];
  return `${d.disks} × ${m.common.num(formatTb(d.sizeTb))} ${m.common.labels.cephMedia[d.media]}`;
}

/** The servers whose disks for a storage differ from those of the others. */
export const otherDisks = (config: ProjectConfig, p: PlanStorage): number[] => {
  const { disks } = storageDetails(config, p);
  return disks
    ? storageNodes(config, p).filter((n) => !sameDisks(disksOn(config, p, n), disks))
    : [];
};

/** `zpool create` for the pool of one server, with a placeholder per disk. */
export function zpoolCreate(layout: ZfsConfig['layout'], count: number, pool: string): string {
  const disk = (i: number) => `/dev/disk/by-id/<DISK-${i + 1}>`;
  const disks = Array.from({ length: count }, (_, i) => disk(i));
  const vdevs =
    layout === 'mirror'
      ? Array.from({ length: Math.floor(disks.length / 2) }, (_, i) =>
          ['mirror', disks[2 * i], disks[2 * i + 1]].join(' '),
        )
      : [[layout, ...disks].join(' ')];
  return `zpool create -o ashift=12 ${pool} \\\n  ${vdevs.join(' \\\n  ')}`;
}

/**
 * How much data a paper names for a storage. Of a cluster that runs it is the disks there are; what
 * somebody typed in as planned is no fact about them. Two papers each did this on their own, and told
 * 112 GB and 2.3 TB of the same cluster (round 30).
 */
export function dataSaid(
  config: ProjectConfig,
  typed: number | null,
  /** The storage is the main one: only of that the guests' disks are counted. */
  main: boolean,
): { tb: number; counted: boolean } | null {
  const counted = config.meta.running && main ? config.cluster.compute.counted?.mainTb : undefined;
  if (counted) return { tb: counted, counted: true };
  return typed === null ? null : { tb: typed, counted: false };
}
