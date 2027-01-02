// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { hostName } from '../model/naming.ts';
import { MESSAGES } from '../i18n/messages.ts';
import type { Locale } from '../i18n/types.ts';
import { hasCeph } from '../model/extraStorage.ts';
import type { CephMedia, CephRelease, OsdLayout, ProjectConfig } from '../model/schema.ts';
import { currentReads, type ServerFacts } from '../model/serverFacts.ts';

/**
 * The Ceph release of the plan: what the cluster runs, else what a new one gets. Proxmox VE 9
 * installs Ceph 20 Tentacle, Proxmox VE 8 has Ceph 19 Squid.
 */
export const cephRelease = (config: ProjectConfig): CephRelease =>
  config.storage.ceph.release ?? (config.meta.pveVersion === 9 ? 'tentacle' : 'squid');

/** The design with the release its running servers have; the oldest, in the middle of an upgrade. */
export function withCephRelease(
  config: ProjectConfig,
  servers: Record<string, ServerFacts>,
): ProjectConfig {
  const told = Object.values(currentReads(servers)).flatMap((f) => f.cephMajor ?? []);
  const release = { 19: 'squid', 20: 'tentacle' }[Math.min(...told)] as CephRelease | undefined;
  if (!hasCeph(config) || !release || config.storage.ceph.release === release) return config;
  return {
    ...config,
    storage: { ...config.storage, ceph: { ...config.storage.ceph, release } },
  };
}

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

/** OSD disks and raw capacity of one node. */
export interface CephHost extends OsdLayout {
  /** 1-based node number. */
  node: number;
  hostname: string;
  rawTb: number;
  /** True when this node has its own layout instead of the default. */
  custom: boolean;
}

export interface CephCapacity {
  nodes: number;
  hosts: CephHost[];
  /** All nodes share one layout (then `osdsPerNode`, `osdSizeTb` and `media` describe it). */
  uniform: boolean;
  osdsPerNode: number;
  osdSizeTb: number;
  media: CephMedia;
  /** Distinct disk types in use. */
  mediaUsed: CephMedia[];
  osdCount: number;
  size: number;
  minSize: number;
  rawTb: number;
  /**
   * Most data the pool can hold: one copy per host, so a host can never hold more than
   * this amount and unevenly sized hosts cap the total (see `maxData`).
   */
  usableTb: number;
  /** Raw capacity that can never be used because the nodes are uneven. */
  strandedTb: number;
  /**
   * With the host failure domain Ceph can only re-create a lost node's copies when more
   * nodes than copies exist. Otherwise PGs stay degraded until the node returns.
   */
  selfHealing: boolean;
  /** Fraction of `usableTb` that is safe to fill, and what limits it. */
  safeRatio: number;
  limit: CapacityLimit;
  /** Node whose failure (node-loss) or disk failure (osd-loss) sets the limit. */
  limitingNode: CephHost | null;
  /** `usableTb × safeRatio`: plan the guest data to stay at or below this. */
  recommendedTb: number;
  /** Planned data in TB, or null when not specified. */
  plannedTb: number | null;
  /** `plannedTb / usableTb` (0–∞), or null. */
  plannedFill: number | null;
}

const round = (n: number, digits = 2) => Math.round(n * 10 ** digits) / 10 ** digits;

/** The OSD layout of node `node` (1-based): its own entry, else the default layout. */
export function osdLayout(config: ProjectConfig, node: number): OsdLayout {
  const ceph = config.storage.ceph;
  return (
    ceph.nodes?.[String(node)] ?? {
      osdsPerNode: ceph.osdsPerNode,
      osdSizeTb: ceph.osdSizeTb,
      media: ceph.media,
    }
  );
}

/**
 * Largest amount of data a replicated pool with `size` copies and the host failure domain
 * can hold on hosts with raw capacities `caps`. Each object puts at most one copy on a
 * host, so the k largest hosts take at most k of the copies and the rest must fit on the
 * others: `min over k < size of (sum of all but the k largest) / (size − k)`.
 */
export function maxData(caps: number[], size: number): number {
  if (caps.length < size) return 0;
  const sorted = [...caps].sort((a, b) => b - a);
  let best = Infinity;
  let rest = sorted.reduce((a, b) => a + b, 0);
  for (let k = 0; k < size; k++) {
    best = Math.min(best, rest / (size - k));
    rest -= sorted[k]!;
  }
  return best;
}

/** The servers (1-based) with a Ceph monitor: the first three, unless a read says otherwise. */
export function cephMonitors(config: ProjectConfig): number[] {
  const n = config.cluster.deployment === 'cluster' ? config.cluster.nodeCount : 1;
  const read = config.storage.ceph.mons?.filter((x) => x <= n) ?? [];
  return read.length > 0 ? read : Array.from({ length: Math.min(3, n) }, (_, i) => i + 1);
}

const choose = (n: number, k: number): number => {
  let out = 1;
  for (let i = 0; i < k; i++) out = (out * (n - i)) / (i + 1);
  return k < 0 || k > n ? 0 : out;
};

/**
 * What the loss of `lost` of `nodes` servers does to a pool whose copies lie on `size` different
 * servers each: the share of its data with fewer than `minSize` copies left, whose I/O stops,
 * and the share without any. For servers of one size; otherwise about that much.
 */
export function cephLoss(
  nodes: number,
  lost: number,
  size: number,
  minSize: number,
): { stopped: number; gone: number } {
  const all = choose(nodes, size);
  if (all === 0) return { stopped: 1, gone: 0 };
  const share = (k: number) => (choose(lost, k) * choose(nodes - lost, size - k)) / all;
  let stopped = 0;
  for (let k = size - minSize + 1; k <= size; k++) stopped += share(k);
  return { stopped, gone: share(size) };
}

/**
 * Capacity of a hyper-converged Ceph cluster with a replicated pool and host failure domain.
 *
 * The safe fill level is the strictest of:
 * - the planning target (80 %, leaving headroom below the 85 % nearfull warning);
 * - node loss: with more nodes than copies, a failed node's data is re-created on the
 *   others, which must then stay below nearfull: `0.85 × maxData(without that node)`;
 *   for identical nodes this is `0.85 × (n − 1) / n` of usable;
 * - OSD loss: with exactly as many nodes as copies every node holds one copy of all data,
 *   and a failed disk's data can only move to the other disks of that node:
 *   `0.85 × (k − 1) × disk size` per node; for identical nodes `0.85 × (k − 1) / k`.
 *
 * With fewer nodes than copies Ceph cannot use the host failure domain at all; capacity is
 * then shown as raw ÷ copies (the `ceph.min-nodes` rule flags the design).
 */
export function cephCapacity(config: ProjectConfig): CephCapacity {
  const ceph = config.storage.ceph;
  const n = config.cluster.deployment === 'cluster' ? config.cluster.nodeCount : 1;
  const size = ceph.replicas;
  const hosts: CephHost[] = Array.from({ length: n }, (_, i) => {
    const layout = osdLayout(config, i + 1);
    return {
      ...layout,
      node: i + 1,
      hostname: hostName(config, i + 1),
      rawTb: layout.osdsPerNode * layout.osdSizeTb,
      custom: ceph.nodes?.[String(i + 1)] !== undefined,
    };
  });
  const caps = hosts.map((h) => h.rawTb);
  const rawTb = caps.reduce((a, b) => a + b, 0);
  const usableTb = n >= size ? maxData(caps, size) : rawTb / size;
  const selfHealing = n > size;
  const same = (h: CephHost) =>
    h.osdsPerNode === hosts[0]!.osdsPerNode &&
    h.osdSizeTb === hosts[0]!.osdSizeTb &&
    h.media === hosts[0]!.media;

  let safeTb = usableTb * CEPH_TARGET_FILL;
  let limit: CapacityLimit = 'fill-target';
  let limitingNode: CephHost | null = null;
  const consider = (tb: number, why: CapacityLimit, host: CephHost) => {
    if (tb < safeTb - 1e-9) {
      safeTb = tb;
      limit = why;
      limitingNode = host;
    }
  };
  if (selfHealing) {
    // Largest nodes first, so on a tie the message names the node whose loss hurts most.
    [...hosts.keys()]
      .sort((a, b) => caps[b]! - caps[a]!)
      .forEach((i) =>
        consider(CEPH_NEARFULL * maxData(caps.toSpliced(i, 1), size), 'node-loss', hosts[i]!),
      );
  } else if (n === size) {
    hosts.forEach((h) => {
      if (h.osdsPerNode > 1)
        consider(CEPH_NEARFULL * (h.osdsPerNode - 1) * h.osdSizeTb, 'osd-loss', h);
    });
  }

  const plannedTb = ceph.plannedDataTb > 0 ? ceph.plannedDataTb : null;
  const safeRatio = usableTb > 0 ? safeTb / usableTb : 0;
  return {
    nodes: n,
    hosts,
    uniform: hosts.every(same),
    osdsPerNode: ceph.osdsPerNode,
    osdSizeTb: ceph.osdSizeTb,
    media: ceph.media,
    mediaUsed: [...new Set(hosts.map((h) => h.media))],
    osdCount: hosts.reduce((a, h) => a + h.osdsPerNode, 0),
    size,
    minSize: CEPH_MIN_SIZE,
    rawTb: round(rawTb),
    usableTb: round(usableTb),
    strandedTb: n >= size ? round(Math.max(0, rawTb - usableTb * size)) : 0,
    selfHealing,
    safeRatio: round(safeRatio, 4),
    limit,
    limitingNode,
    recommendedTb: round(safeTb),
    plannedTb,
    plannedFill: plannedTb === null || usableTb === 0 ? null : plannedTb / usableTb,
  };
}

/** Short layout text, e.g. `4 × 3.84 TB NVMe`. */
export function describeLayout(l: OsdLayout, locale: Locale = 'en'): string {
  const m = MESSAGES[locale];
  return m.engine.network.ceph.layout(
    l.osdsPerNode,
    m.common.num(formatTb(l.osdSizeTb)),
    m.common.labels.cephMedia[l.media],
  );
}

/**
 * The OSD layout of all nodes, grouping nodes with the same layout:
 * `pve1–pve2: 4 × 3.84 TB NVMe · pve3: 6 × 1.92 TB SATA/SAS SSD`.
 */
export function describeHosts(cap: CephCapacity, locale: Locale = 'en'): string {
  const groups: { layout: string; names: string[] }[] = [];
  for (const h of cap.hosts) {
    const layout = describeLayout(h, locale);
    const same = groups.find((g) => g.layout === layout);
    if (same) same.names.push(h.hostname);
    else groups.push({ layout, names: [h.hostname] });
  }
  // `pve1–pve3` only when there is a pve2: a server that is gone is in no list.
  const number = (name: string) => Number(/(\d+)$/.exec(name)?.[1] ?? NaN);
  const stem = (name: string) => name.replace(/\d+$/, '');
  const inARow = (names: string[]) =>
    names.length > 1 &&
    names.every((n, i) => stem(n) === stem(names[0]!) && number(n) === number(names[0]!) + i);
  return groups
    .map((g) => {
      const who = inARow(g.names) ? `${g.names[0]}–${g.names.at(-1)}` : g.names.join(', ');
      return `${who}: ${g.layout}`;
    })
    .join(' · ');
}

/** `7.68 TB`, `15.4 TB`, `184 TB`; `850 GB` below 1 TB. */
export function formatTb(tb: number): string {
  if (Math.round(tb * 1000) < 1000) return `${Math.round(tb * 1000)} GB`;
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
export function limitExplanation(c: CephCapacity, locale: Locale = 'en'): string {
  const t = MESSAGES[locale].engine.network.ceph;
  const nearfull = pct(CEPH_NEARFULL);
  const host = c.limitingNode;
  switch (c.limit) {
    case 'node-loss':
      return c.uniform || !host
        ? t.nodeLossUniform(c.nodes - 1, nearfull)
        : t.nodeLossHost(host.hostname, nearfull);
    case 'osd-loss': {
      const k = (host?.osdsPerNode ?? c.osdsPerNode) - 1;
      return c.uniform || !host
        ? t.osdLossUniform(c.nodes, c.size, k, nearfull)
        : t.osdLossHost(c.nodes, c.size, k, host.hostname, nearfull);
    }
    default:
      return t.fillTarget(nearfull);
  }
}
