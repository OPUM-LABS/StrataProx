import { hasCeph, planStorages, storageNodes } from '../model/extraStorage.ts';
import { allCompute, derive } from '../model/derive.ts';
import type { ProjectConfig } from '../model/schema.ts';
import { cephCapacity } from './cephCapacity.ts';

/**
 * Compute sizing (PLAN.md v1.3 item 2): does the planned guest load fit, also with one
 * server down? Inputs are totals (cores and RAM per server, vCPUs and RAM of all guests);
 * 0 means "not specified" and turns the matching result into `null`.
 *
 * Host RAM that guests cannot use is reserved per server:
 * - Proxmox VE itself (`PVE_RESERVE_GB`);
 * - the ZFS ARC: 10 % of RAM, at most 16 GiB (the installer default), when ZFS is used;
 * - Ceph: `osd_memory_target` (4 GiB) per OSD, plus monitor and manager on the first three.
 */

export const PVE_RESERVE_GB = 4;
export const ZFS_ARC_SHARE = 0.1;
export const ZFS_ARC_MAX_GB = 16;
export const CEPH_GB_PER_OSD = 4;
export const CEPH_MON_MGR_GB = 2;
/** RAM use above this share of the guest RAM is tight (no room for peaks or growth). */
export const RAM_TIGHT = 0.9;
/** vCPU to physical core ratios: above the first is worth a note, above the second a warning. */
export const VCPU_NOTE = 4;
export const VCPU_HIGH = 8;

export interface HostReserve {
  node: number;
  pveGb: number;
  zfsGb: number;
  cephGb: number;
  /** RAM left for guests on this server. */
  guestGb: number;
}

export interface ComputeSizing {
  nodes: number;
  /** HA is on in a cluster, so the load must also fit with one server down. */
  ha: boolean;
  /** Hardware and load are both given for RAM / for CPU. */
  ramKnown: boolean;
  cpuKnown: boolean;
  hosts: HostReserve[];
  /** Reserved RAM per server (the largest, when servers differ). */
  reservedGb: number;
  guestRamGb: number;
  /** Guest RAM with the server down that offers the most guest RAM. */
  guestRamAfterFailureGb: number | null;
  /** Planned guest RAM as a share of the guest RAM (1 = full). */
  ramUse: number | null;
  ramUseAfterFailure: number | null;
  /**
   * What the hardware alone leaves for guests, with HA counted with one server down: RAM in
   * GB, and vCPUs at `VCPU_NOTE` per core. null = the server's RAM or cores are not given.
   */
  guestRoom: { ramGb: number | null; vcpus: number | null };
  /** Physical cores of all servers, and with the one missing that has the most; null = open. */
  cores: number | null;
  coresAfterFailure: number | null;
  vcpuRatio: number | null;
  vcpuRatioAfterFailure: number | null;
}

/** Any ZFS pool on the servers, so ZFS takes RAM for its cache. */
export const usesZfs = (config: ProjectConfig): boolean =>
  config.storage.primary === 'zfs-replication' ||
  config.storage.bootDisk === 'zfs-mirror' ||
  planStorages(config).some((p) => p.kind === 'local-zfs');

const zfsOn = (config: ProjectConfig, node: number): boolean =>
  config.storage.bootDisk === 'zfs-mirror' ||
  planStorages(config).some(
    (p) =>
      (p.kind === 'local-zfs' || p.kind === 'zfs-replication') &&
      storageNodes(config, p).includes(node),
  );

export function computeSizing(config: ProjectConfig): ComputeSizing {
  const d = derive(config);
  const c = config.cluster.compute;
  const n = d.nodeCount;
  const ceph = hasCeph(config) ? cephCapacity(config) : null;
  const compute = allCompute(config);

  const hosts: HostReserve[] = Array.from({ length: n }, (_, i) => {
    const node = i + 1;
    const ram = compute[i]!.ramPerNodeGb;
    const zfsGb =
      zfsOn(config, node) && ram > 0 ? Math.min(ram * ZFS_ARC_SHARE, ZFS_ARC_MAX_GB) : 0;
    const osds = ceph?.hosts[i]?.osdsPerNode ?? 0;
    const cephGb = ceph ? osds * CEPH_GB_PER_OSD + (node <= 3 ? CEPH_MON_MGR_GB : 0) : 0;
    const guestGb = Math.max(0, ram - PVE_RESERVE_GB - zfsGb - cephGb);
    return { node, pveGb: PVE_RESERVE_GB, zfsGb, cephGb, guestGb };
  });

  const ha = d.isCluster && config.cluster.haRequired;
  const guestRamGb = hosts.reduce((sum, h) => sum + h.guestGb, 0);
  const largest = Math.max(...hosts.map((h) => h.guestGb));
  const guestRamAfterFailureGb = d.isCluster ? guestRamGb - largest : null;
  const ramGiven = compute.every((x) => x.ramPerNodeGb > 0);
  const ramKnown = ramGiven && c.plannedRamGb > 0;
  // Like the RAM: after a failure the server with the most cores is the one missing.
  const coresGiven = compute.every((x) => x.cores > 0);
  const cores = compute.reduce((sum, x) => sum + x.cores, 0);
  const coresAfterFailure = cores - Math.max(...compute.map((x) => x.cores));
  const cpuKnown = coresGiven && c.plannedVcpu > 0;
  const share = (planned: number, available: number | null) =>
    available === null ? null : available > 0 ? planned / available : Infinity;

  return {
    nodes: n,
    ha,
    ramKnown,
    cpuKnown,
    hosts,
    reservedGb: Math.max(...hosts.map((h) => h.pveGb + h.zfsGb + h.cephGb)),
    guestRamGb,
    guestRamAfterFailureGb,
    ramUse: ramKnown ? share(c.plannedRamGb, guestRamGb) : null,
    ramUseAfterFailure:
      ramKnown && d.isCluster ? share(c.plannedRamGb, guestRamAfterFailureGb) : null,
    guestRoom: {
      ramGb: ramGiven ? ((ha ? guestRamAfterFailureGb : null) ?? guestRamGb) : null,
      vcpus: coresGiven ? (ha ? coresAfterFailure : cores) * VCPU_NOTE : null,
    },
    cores: coresGiven ? cores : null,
    coresAfterFailure: coresGiven && d.isCluster ? coresAfterFailure : null,
    vcpuRatio: cpuKnown ? c.plannedVcpu / cores : null,
    vcpuRatioAfterFailure: cpuKnown && d.isCluster ? c.plannedVcpu / coresAfterFailure : null,
  };
}

/** Whole GB, or one decimal below 10 GB. */
export function formatGb(gb: number): string {
  return `${gb < 10 && !Number.isInteger(gb) ? gb.toFixed(1) : Math.round(gb)} GB`;
}

/** "3 : 1"-style ratio with at most one decimal. */
export function formatRatio(r: number): string {
  return `${Number.isInteger(r) ? r : r.toFixed(1)} : 1`;
}

/** Share as a whole percent; anything that cannot fit shows as "> 999 %". */
/** A little too much is more than 100 %, not 100 %. */
export function formatShare(share: number): string {
  return Number.isFinite(share) && share < 10
    ? `${share > 1 ? Math.ceil(share * 100) : Math.round(share * 100)} %`
    : '> 999 %';
}
