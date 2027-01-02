// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { disksOn, planStorages, storageNodes, type PlanStorage } from '../model/extraStorage.ts';
import type { ProjectConfig } from '../model/schema.ts';
import { computeSizing } from './computeSizing.ts';
import { consumerZfsPools } from './ssdWear.ts';
import { spaceOf } from './storageCapacity.ts';

/**
 * Which ZFS caches help this plan (v1.39): RAM first, and the extra devices only where they
 * do something. Advice, not settings: nothing of it is planned or ordered.
 */

/** `open`: the plan lacks a figure; `ok`: as planned; `more`: give it more; `maybe`: only for some loads; `no`: no use here. */
export type CacheVerdict = 'open' | 'ok' | 'more' | 'maybe' | 'no';
export type CachePart = 'ram' | 'l2arc' | 'slog' | 'special';

export interface CacheAdvice {
  part: CachePart;
  verdict: CacheVerdict;
  /** Which text gives the reason. */
  reason: 'unknown' | 'enough' | 'short' | 'ssd' | 'weakSsd' | 'hdd';
  /** RAM per server in GB: planned for the cache, and by the rule of thumb. */
  ram?: { plannedGb: number; ruleGb: number | null };
  command?: string;
}

/** Guests are on ZFS: on the main storage or on an extra one. */
export const zfsForGuests = (c: ProjectConfig): boolean =>
  c.storage.primary === 'zfs-replication' ||
  planStorages(c).some((p) => !p.main && p.kind === 'local-zfs');

const onZfs = (c: ProjectConfig): PlanStorage[] =>
  planStorages(c).filter((p) => p.kind === 'zfs-replication' || p.kind === 'local-zfs');
/** The first pool on hard disks: there, a cache can be worth it. */
const hddPool = (c: ProjectConfig): PlanStorage | undefined =>
  onZfs(c).find((p) => storageNodes(c, p).some((n) => disksOn(c, p, n)?.media === 'hdd'));
export const zfsOnHdd = (c: ProjectConfig): boolean => hddPool(c) !== undefined;

/** Rule of thumb of the Proxmox VE documentation: 2 GiB, plus 1 GiB per TiB of storage. */
function ruleGb(c: ProjectConfig): number | null {
  const tb = onZfs(c).reduce((sum, p) => sum + (spaceOf(c, p)?.poolTb ?? 0), 0);
  return tb ? Math.ceil(2 + (tb * 1e12) / 2 ** 40) : null;
}

export function zfsAdvice(c: ProjectConfig): CacheAdvice[] {
  if (!zfsForGuests(c)) return [];
  const planned = Math.min(...computeSizing(c).hosts.map((h) => h.zfsGb));
  const rule = ruleGb(c);
  const ram: CacheAdvice =
    planned === 0
      ? { part: 'ram', verdict: 'open', reason: 'unknown' }
      : {
          part: 'ram',
          ...(rule !== null && rule > planned
            ? { verdict: 'more', reason: 'short' }
            : { verdict: 'ok', reason: 'enough' }),
          ram: { plannedGb: planned, ruleGb: rule },
        };
  const slow = hddPool(c);
  if (slow)
    return [
      ram,
      {
        part: 'slog',
        verdict: 'maybe',
        reason: 'hdd',
        command: `zpool add ${slow.id} log mirror /dev/disk/by-id/<SSD-1> /dev/disk/by-id/<SSD-2>`,
      },
      {
        part: 'special',
        verdict: 'maybe',
        reason: 'hdd',
        command: `zpool add ${slow.id} special mirror /dev/disk/by-id/<SSD-1> /dev/disk/by-id/<SSD-2>`,
      },
      {
        part: 'l2arc',
        verdict: 'maybe',
        reason: 'hdd',
        command: `zpool add ${slow.id} cache /dev/disk/by-id/<SSD>`,
      },
    ];
  // On the boot disks, their class counts.
  const weak = (consumerZfsPools(c)?.length ?? 0) > 0;
  return [
    ram,
    { part: 'slog', verdict: weak ? 'maybe' : 'no', reason: weak ? 'weakSsd' : 'ssd' },
    { part: 'special', verdict: 'no', reason: 'ssd' },
    { part: 'l2arc', verdict: 'no', reason: 'ssd' },
  ];
}

/** Whether there is anything to do for the cache: more RAM, or a disk that can be worth it. */
export const zfsHelps = (c: ProjectConfig): boolean =>
  zfsAdvice(c).some((a) => a.verdict === 'more' || a.verdict === 'maybe');

/**
 * Sets the limit for the RAM of ZFS where there is none: as the installer does, 10 % of the
 * RAM and at most 16 GiB. A limit somebody set stays.
 */
export function arcLimitCommands(
  c: ProjectConfig,
  t: { look: string; set: string; min: string; boot: string },
): string {
  // Above 512 GB, the minimum ZFS picks (1/32 of the RAM) would be over the limit.
  const large = computeSizing(c).hosts.some((h) => h.guestGb + h.pveGb + h.zfsGb + h.cephGb >= 512);
  return [
    `grep -s zfs_arc_max /etc/modprobe.d/zfs.conf   ${t.look}`,
    t.set,
    'if ! grep -qs zfs_arc_max /etc/modprobe.d/zfs.conf; then',
    "  max=$(( $(awk '/^MemTotal/ {print $2}' /proc/meminfo) * 1024 / 10 ))",
    '  if [ "$max" -gt $((16 << 30)) ]; then max=$((16 << 30)); fi',
    ...(large
      ? [
          `  ${t.min}`,
          '  echo "options zfs zfs_arc_min=$((4 << 30))" >> /etc/modprobe.d/zfs.conf',
          '  echo $((4 << 30)) > /sys/module/zfs/parameters/zfs_arc_min',
        ]
      : []),
    '  echo "options zfs zfs_arc_max=$max" >> /etc/modprobe.d/zfs.conf',
    '  echo "$max" > /sys/module/zfs/parameters/zfs_arc_max',
    ...(c.storage.bootDisk === 'hw-raid' ? [] : [`  update-initramfs -u -k all   ${t.boot}`]),
    'fi',
    'awk \'$1 == "c_max" {printf "%.1f GiB\\n", $3 / 2^30}\' /proc/spl/kstat/zfs/arcstats',
  ].join('\n');
}
