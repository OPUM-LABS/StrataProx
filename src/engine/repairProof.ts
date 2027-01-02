// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import type { Change, ProjectConfig } from '../model/schema.ts';
import { currentReads, type ServerFacts } from '../model/serverFacts.ts';
import type { PlanStep } from './deploymentPlan.ts';
import { swapOf, type RoleDisk } from './diskRoles.ts';
import { osdLayout } from './cephCapacity.ts';
import { dataPools } from './poolRepair.ts';
import { nodeInfo } from './networkRenderer.ts';

/**
 * What a read says about each step of a repair of a disk: done, not done, or that it cannot tell
 * (null). One place for the ticks StrataProx sets, for those it takes back, and for what it says
 * against one (round 29). Pure.
 */
export type Proof = boolean | null;
type Reads = Record<string, ServerFacts>;
type Of = Pick<Change, 'repair' | 'before' | 'disksWere' | 'osdsWere'>;

const PART = /^change\.repair\.(.+)\.(osd|boot|pool)(?:\.(\w+))?$/;
/** Whether a step is one of these, and which. */
export const diskStep = (id: string): { kind: 'osd' | 'boot' | 'pool'; part: string } | null => {
  const m = PART.exec(id);
  return m && { kind: m[2] as 'osd' | 'boot' | 'pool', part: m[3] ?? '' };
};

export function repairProof(change: Of, target: ProjectConfig, reads: Reads, id: string): Proof {
  const step = diskStep(id);
  const { repair } = change;
  if (!step || !repair) return null;
  const f = reads[String(repair.node)];
  const swap = swapOf(change, f);
  // The right disk went out, and no other one.
  const well = swap && swap.lost.length === 0 && swap.missed === null;
  const swapped: Proof = swap && (swap.in.length > 0 ? well === true : false);
  const poolIll = f?.zfs?.some((p) => p.name === (step.kind === 'boot' ? 'rpool' : repair.pool) && !p.well) ?? false; // prettier-ignore
  const isIn: Proof = swap && swapped === true && swap.inUse;
  // It is in, and its pool is still in trouble: written over once more, or not copied yet.
  const used: Proof = isIn === true && poolIll && step.kind !== 'osd' ? null : isIn;
  if (step.kind === 'boot')
    // Whether a server starts from a disk no read tells; that it cannot yet, it does.
    return step.part === 'swap' ? swapped : step.part === 'copy' ? used : used === false ? false : null; // prettier-ignore
  if (step.kind === 'pool') {
    if (step.part === 'find') return swapped === true ? true : null;
    if (step.part === 'swap') return swapped;
    if (step.part === 'replace') return used;
    if (!used || !f) return used;
    return dataPools([f]).some((p) => p.name === repair.pool && p.well === true) ? true : null;
  }
  const newest = Object.values(reads).sort((a, b) => Date.parse(b.collectedAt) - Date.parse(a.collectedAt))[0]; // prettier-ignore
  const ceph = newest?.cephCluster ?? f?.cephCluster;
  if (!ceph || !newest) return step.part === 'swap' ? swapped : null;
  const host = nodeInfo(change.before, repair.node).hostname;
  const mine = ceph.osds.filter((o) => o.host === host);
  const healthy = newest.live.cephHealth === 'HEALTH_OK';
  // By their numbers; a change begun before those were kept knows nothing of them.
  const gone: Proof = change.osdsWere ? change.osdsWere.some((n) => !mine.some((o) => o.id === n)) || (swapped === true && mine.length === change.osdsWere.length && mine.every((o) => o.up)) : null; // prettier-ignore
  switch (step.part) {
    case 'out':
      // Out is not enough: Ceph has to have made the copies elsewhere.
      return gone === true || (mine.some((o) => !o.in) ? healthy || null : gone);
    case 'destroy':
      return gone;
    case 'swap':
      return swapped;
    default: {
      const up = mine.filter((o) => o.up && o.in).length;
      // As many as before run before it as well: only another disk in the server proves it.
      if (!swapped) return swapped;
      return up === osdLayout(target, repair.node).osdsPerNode ? healthy || null : false;
    }
  }
}

/** Ticked steps that the servers say are not done: the ticks go (a read has just come). */
export const disproved = (
  steps: readonly PlanStep[],
  ticked: (key: string) => boolean,
  change: Of,
  target: ProjectConfig,
  reads: Reads,
): PlanStep[] =>
  steps.filter((s) => diskStep(s.id) && ticked(s.key) && repairProof(change, target, reads, s.id) === false); // prettier-ignore

/** The disk to pull, as far as a read tells which; else those it can be. */
export function diskToPull(
  change: Of,
  f: ServerFacts | undefined,
  was: readonly RoleDisk[],
): RoleDisk[] {
  // prettier-ignore
  const kind = change.repair?.kind;
  const what = kind === 'osd' ? 'ceph' : kind === 'boot-disk' ? 'system' : 'pool';
  const all = was.filter((d) => d.what === what && (kind !== 'pool-disk' || !change.repair?.pool || d.of === change.repair.pool)); // prettier-ignore
  // Out of Ceph it carries nothing any more, and its serial number is still the same.
  const freed = all.filter((d) => f?.disks.some((x) => x.serial.trim() === d.serial && d.serial.length > 3 && !x.used)); // prettier-ignore
  if (kind === 'osd' && freed.length === 1) return freed;
  const ill = all.filter((d) => d.ill);
  return ill.length === 1 ? ill : all;
}

/** What takes back what is done when a repair is cancelled, where one command does. */
export function undoOf(
  change: Pick<Change, 'repair' | 'before' | 'disksWere'>,
  done: readonly string[],
  servers: Reads,
): string[] {
  const { repair } = change;
  if (repair?.kind === 'boot-disk' || repair?.kind === 'pool-disk') {
    // Taken out of its pool and still in the server: no step is ticked for that, and it lacked a word.
    const f = currentReads(servers)[String(repair.node)];
    const pool = repair.kind === 'boot-disk' ? 'rpool' : repair.pool;
    const swap = swapOf(change, f);
    if (!pool || !f || (swap && swap.in.length + swap.out.length > 0)) return [];
    if (f.zfs?.some((p) => p.name === pool && p.well)) return [];
    const host = nodeInfo(change.before, repair.node).hostname;
    return [
      `# ${host}`,
      `OUT=$(zpool status ${pool} | awk '$2 == "OFFLINE" {print $1}')`,
      `[ "$(hostname)" = ${host} ] && [ -n "$OUT" ] && zpool online ${pool} $OUT`,
      `zpool status ${pool}`,
    ];
  }
  const parts = done.flatMap((k) => diskStep(k) ?? []).filter((x) => x.kind === 'osd').map((x) => x.part); // prettier-ignore
  if (change.repair?.kind !== 'osd' || !parts.includes('out') || parts.length > 2) return [];
  const host = nodeInfo(change.before, change.repair.node).hostname;
  if (parts.length === 2) {
    // Its OSD is gone and the disk is still in the server: it goes back in as a new one.
    if (!parts.includes('destroy')) return [];
    const pull = diskToPull(change, currentReads(servers)[String(change.repair.node)], change.disksWere ?? []); // prettier-ignore
    const [one] = pull.length === 1 ? pull : [];
    return [
      `# ${host}${one ? `: ${one.label}` : ''}`,
      `pveceph osd create /dev/${one?.name ?? '<DISK>'}`,
    ];
  }
  const osds = Object.values(currentReads(servers)).find((f) => f.cephCluster)?.cephCluster?.osds ?? []; // prettier-ignore
  const out = osds.filter((o) => o.host === host && !o.in);
  return [`ceph osd in ${out.length === 1 ? out[0]!.id : '<ID>'}`];
}
