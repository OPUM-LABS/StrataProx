import type { CephMedia, ProjectConfig } from '../model/schema.ts';

/** Ceph defaults: `mon_osd_nearfull_ratio` and `mon_osd_full_ratio`. */
export const CEPH_NEARFULL = 0.85;
export const CEPH_FULL = 0.95;
/** Planning target: keep normal operation below this fill level. */
export const CEPH_TARGET_FILL = 0.8;
/** Disks are sold in decimal TB; Ceph and Proxmox report binary TiB. */
export const TB_TO_TIB = 1e12 / 2 ** 40;
/** Every replicated pool is planned with min_size=2. */
export const CEPH_MIN_SIZE = 2;

export const CEPH_MEDIA_LABEL: Record<CephMedia, string> = {
  nvme: 'NVMe',
  ssd: 'SATA/SAS SSD',
  hdd: 'HDD',
};

export type CapacityLimit = 'fill-target' | 'node-loss' | 'osd-loss';

export interface CephCapacity {
  nodes: number;
  osdsPerNode: number;
  osdCount: number;
  osdSizeTb: number;
  media: CephMedia;
  size: number;
  minSize: number;
  rawTb: number;
  /** Raw capacity divided by the number of copies: the absolute ceiling. */
  usableTb: number;
  /**
   * With the host failure domain Ceph can only re-create a lost node's copies when more
   * nodes than copies exist. Otherwise PGs stay degraded until the node returns.
   */
  selfHealing: boolean;
  /** Fraction of `usableTb` that is safe to fill, and what limits it. */
  safeRatio: number;
  limit: CapacityLimit;
  /** `usableTb × safeRatio`: plan the guest data to stay at or below this. */
  recommendedTb: number;
  /** Planned data in TB, or null when not specified. */
  plannedTb: number | null;
  /** `plannedTb / usableTb` (0–∞), or null. */
  plannedFill: number | null;
}

const round = (n: number, digits = 2) => Math.round(n * 10 ** digits) / 10 ** digits;

/**
 * Capacity of a hyper-converged Ceph cluster with a replicated pool and host failure domain.
 *
 * The safe fill level is the strictest of:
 * - the planning target (80 %, leaving headroom below the 85 % nearfull warning);
 * - node loss: with more nodes than copies, a failed node's data is re-created on the
 *   remaining nodes, which must then stay below nearfull: `0.85 × (n − 1) / n`;
 * - OSD loss: with exactly as many nodes as copies a failed disk's data can only move to the
 *   other OSDs of the same node, which must stay below nearfull: `0.85 × (k − 1) / k`.
 */
export function cephCapacity(config: ProjectConfig): CephCapacity {
  const ceph = config.storage.ceph;
  const nodes = config.cluster.deployment === 'cluster' ? config.cluster.nodeCount : 1;
  const size = ceph.replicas;
  const osdCount = nodes * ceph.osdsPerNode;
  const rawTb = osdCount * ceph.osdSizeTb;
  const usableTb = rawTb / size;
  const selfHealing = nodes > size;

  let safeRatio = CEPH_TARGET_FILL;
  let limit: CapacityLimit = 'fill-target';
  const consider = (ratio: number, why: CapacityLimit) => {
    if (ratio < safeRatio) {
      safeRatio = ratio;
      limit = why;
    }
  };
  if (selfHealing) consider((CEPH_NEARFULL * (nodes - 1)) / nodes, 'node-loss');
  else if (ceph.osdsPerNode > 1)
    consider((CEPH_NEARFULL * (ceph.osdsPerNode - 1)) / ceph.osdsPerNode, 'osd-loss');

  const plannedTb = ceph.plannedDataTb > 0 ? ceph.plannedDataTb : null;
  return {
    nodes,
    osdsPerNode: ceph.osdsPerNode,
    osdCount,
    osdSizeTb: ceph.osdSizeTb,
    media: ceph.media,
    size,
    minSize: CEPH_MIN_SIZE,
    rawTb: round(rawTb),
    usableTb: round(usableTb),
    selfHealing,
    safeRatio: round(safeRatio, 4),
    limit,
    recommendedTb: round(usableTb * safeRatio),
    plannedTb,
    plannedFill: plannedTb === null || usableTb === 0 ? null : plannedTb / usableTb,
  };
}

/** `7.68 TB`, `15.4 TB`, `184 TB`; `850 GB` below 1 TB. */
export function formatTb(tb: number): string {
  if (tb < 1) return `${Math.round(tb * 1000)} GB`;
  return `${tb >= 100 ? Math.round(tb) : round(tb, tb >= 10 ? 1 : 2)} TB`;
}

/** `11.2 TiB`. */
export function formatTib(tb: number): string {
  const tib = tb * TB_TO_TIB;
  return tib < 1
    ? `${Math.round(tib * 1024)} GiB`
    : `${tib >= 100 ? Math.round(tib) : round(tib, 1)} TiB`;
}

export const pct = (ratio: number) => `${Math.round(ratio * 100)} %`;

/** One-sentence explanation of what limits the safe fill level. */
export function limitExplanation(c: CephCapacity): string {
  switch (c.limit) {
    case 'node-loss':
      return `If a node fails, Ceph re-creates its copies on the remaining ${c.nodes - 1} nodes; they must still stay below the ${pct(CEPH_NEARFULL)} nearfull mark afterwards.`;
    case 'osd-loss':
      return `With ${c.nodes} nodes and ${c.size} copies, a failed disk's data can only move to the other ${c.osdsPerNode - 1} OSD${c.osdsPerNode - 1 === 1 ? '' : 's'} in the same node, which must stay below the ${pct(CEPH_NEARFULL)} nearfull mark.`;
    default:
      return `Keeps normal operation below the ${pct(CEPH_NEARFULL)} nearfull warning, with room for growth and rebalancing.`;
  }
}
