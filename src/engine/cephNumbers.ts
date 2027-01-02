// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { hasCeph } from '../model/extraStorage.ts';
import type { ProjectConfig } from '../model/schema.ts';
import { currentReads, type ServerFacts } from '../model/serverFacts.ts';
import { cephCapacity, CEPH_NEARFULL } from './cephCapacity.ts';
import { slowOsds } from './lookNow.ts';
import type { DaySummary, TrendPoint } from './readHistory.ts';
import { cephLimit } from './storageFill.ts';

/**
 * Ceph in numbers, as the last read of a server saw it: every disk, every pool, and the state of
 * the data. What a release of Ceph does not tell, or calls differently, is null and never a
 * guess. Pure.
 */

export type OsdMark = 'down' | 'out' | 'full' | 'slow';
export interface OsdNumbers {
  id: number;
  host: string;
  /** nvme, ssd or hdd; '' = not told. */
  kind: string;
  sizeBytes: number | null;
  /** Used part, 0 to 1. */
  used: number | null;
  pgs: number | null;
  /** Milliseconds for a write. */
  ms: number | null;
  /** What is wrong with it, the worst first. */
  marks: OsdMark[];
  /** Of a slow one: what the others take. */
  usual?: number;
}
export interface PoolNumbers {
  name: string;
  size: number;
  minSize: number;
  pgs: number | null;
  storedBytes: number | null;
  used: number | null;
  freeBytes: number | null;
}
/** `good`: every copy is there. `works`: copies are missing or move. `bad`: some cannot be reached. */
export type DataState = 'good' | 'works' | 'bad';
export interface CephNumbers {
  /** When it was read. */
  at: string;
  health: string | null;
  problems: string[];
  osds: OsdNumbers[];
  pools: PoolNumbers[];
  data: { state: DataState; parts: number; states: { state: string; count: number }[] } | null;
  /** Part of the data that lacks a copy, and that is in the wrong place. */
  degraded: number;
  misplaced: number;
  /** Per second at that moment; null = not told. */
  traffic: {
    read: number;
    written: number;
    reads: number;
    writes: number;
    repaired: number;
  } | null;
  used: number | null;
  /** Up to here the data of a failed disk or server still fits. */
  limit: number | null;
  /** After a failed server there are others to make its copies on. */
  heals: boolean;
  /** The emptiest and the fullest disk, when they are far apart. */
  uneven: { from: number; to: number } | null;
  /** The script on the server told the numbers of the disks. */
  detailed: boolean;
}

/** Of a part (PG) in these states nothing is missing. */
const CLEAN = new Set(['active', 'clean', 'scrubbing', 'deep']);
/** These need somebody, whatever else they are. */
const BROKEN = /inconsistent|incomplete|\bdown\b|stale|unfound|recovery_toofull|backfill_toofull/;
const FAR_APART = 0.2;

function dataState(states: readonly { state: string; count: number }[]): DataState {
  // One that is not active answers no guest.
  if (states.some((s) => BROKEN.test(s.state) || !s.state.split('+').includes('active')))
    return 'bad';
  return states.every((s) => s.state.split('+').every((x) => CLEAN.has(x))) ? 'good' : 'works';
}

/** null = no read tells of a Ceph. */
const healsServer = (config: ProjectConfig): boolean => {
  if (!hasCeph(config)) return true;
  const { nodes, size } = cephCapacity(config);
  return nodes > size;
};

export function cephNumbers(
  config: ProjectConfig,
  servers: Record<string, ServerFacts>,
): CephNumbers | null {
  const facts = Object.values(currentReads(servers))
    .filter((f) => f.cephCluster)
    // One without the numbers of the disks counts only when no other has them.
    .sort(
      (a, b) =>
        Number(!!b.cephCluster!.now) - Number(!!a.cephCluster!.now) ||
        b.collectedAt.localeCompare(a.collectedAt),
    )[0];
  if (!facts) return null;
  const c = facts.cephCluster!;
  const slow = new Map(
    slowOsds(
      c.osds.flatMap(
        (o) =>
        o.ms === undefined || !o.up ? [] : [{ id: o.id, host: o.host, ms: o.ms, hdd: o.kind === 'hdd' }], // prettier-ignore
      ),
    ).map((o) => [o.id, o.usual]),
  );
  const osds = c.osds.map((o): OsdNumbers => {
    const usual = slow.get(o.id);
    return {
      ...{ id: o.id, host: o.host, kind: o.kind ?? '', sizeBytes: o.sizeBytes ?? null },
      ...{ used: o.used ?? null, pgs: o.pgs ?? null, ms: o.up ? (o.ms ?? null) : null },
      marks: [
        ...(!o.up ? (['down'] as const) : !o.in ? (['out'] as const) : []),
        ...((o.used ?? 0) >= CEPH_NEARFULL ? (['full'] as const) : []),
        ...(usual !== undefined ? (['slow'] as const) : []),
      ],
      ...(usual !== undefined && { usual: Math.max(usual, 1) }),
    };
  });
  const fills = osds.filter((o) => o.used !== null && !o.marks.includes('down') && !o.marks.includes('out')).map((o) => o.used!); // prettier-ignore
  const [low, high] = [Math.min(...fills), Math.max(...fills)];
  const now = c.now;
  return {
    ...{ at: facts.collectedAt, health: facts.live.cephHealth, problems: c.problems, osds },
    pools: (c.pools ?? []).map((p) => ({
      ...{ name: p.name, size: p.size, minSize: p.minSize, pgs: p.pgs ?? null },
      ...{ storedBytes: p.storedBytes ?? null, used: p.used ?? null },
      freeBytes: p.freeBytes ?? null,
    })),
    data: now?.pgs.length
      ? {
          ...{ state: dataState(now.pgs), states: now.pgs },
          parts: now.pgs.reduce((sum, p) => sum + p.count, 0),
        }
      : null,
    ...{ degraded: now?.degraded ?? 0, misplaced: now?.misplaced ?? 0 },
    traffic: now
      ? {
          ...{ read: now.readBytes, written: now.writtenBytes, reads: now.reads },
          ...{ writes: now.writes, repaired: now.repairedBytes },
        }
      : null,
    ...{ used: c.usedRatio ?? null, limit: cephLimit(config), heals: healsServer(config) }, // prettier-ignore
    uneven: fills.length > 2 && high - low >= FAR_APART && high >= 0.5 ? { from: low, to: high } : null, // prettier-ignore
    detailed: osds.some((o) => o.used !== null || o.ms !== null),
  };
}

// ------------------------------------------------------------------ over the kept nights

/** What the nights say about one disk. */
export interface OsdTrend {
  used: TrendPoint[];
  ms: TrendPoint[];
  /** In how many of the last reads with numbers it was slow. */
  slow: number;
  reads: number;
}
/** So many reads tell whether a disk is slow again and again. */
const LAST = 7;

export function osdTrends(days: readonly DaySummary[]): Map<number, OsdTrend> {
  const out = new Map<number, OsdTrend>();
  const told = days.filter((d) => d.ceph);
  const last = new Set(told.slice(-LAST).map((d) => d.day));
  for (const d of told)
    for (const [id, used, ms] of d.ceph!.osds) {
      const t = out.get(id) ?? { used: [], ms: [], slow: 0, reads: 0 };
      if (used !== null) t.used.push({ day: d.day, value: used });
      if (ms !== null) t.ms.push({ day: d.day, value: ms });
      if (last.has(d.day) && ms !== null) {
        t.reads += 1;
        if (d.ceph!.slow.includes(id)) t.slow += 1;
      }
      out.set(id, t);
    }
  return out;
}

/** The used room of all of Ceph in percent. */
export const usedTrend = (days: readonly DaySummary[]): TrendPoint[] =>
  days.flatMap((d) => (d.ceph && d.ceph.used !== null ? [{ day: d.day, value: d.ceph.used }] : []));

/** Disks that were slow in most of the last nights: one night alone can be a backup. */
export function slowAgain(
  days: readonly DaySummary[],
): { id: number; host: string; slow: number; reads: number }[] {
  // prettier-ignore
  const newest = days.filter((d) => d.ceph).at(-1);
  // Ceph is gone, or nobody has read it lately.
  if (!newest || newest.day !== days.at(-1)?.day) return [];
  const here = new Set(newest.ceph!.osds.map(([id]) => id));
  const hosts = new Map(newest.ceph!.hosts);
  return [...osdTrends(days)]
    .filter(([id, t]) => here.has(id) && t.slow >= 3 && t.slow * 2 > t.reads)
    .map(([id, t]) => ({ id, host: hosts.get(id) ?? '', slow: t.slow, reads: t.reads }))
    .sort((a, b) => b.slow - a.slow || a.id - b.id);
}
