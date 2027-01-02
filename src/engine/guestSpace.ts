// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import type { Guest } from '../model/guests.ts';
import type { Move, ProjectConfig } from '../model/schema.ts';
import type { ServerFacts } from '../model/serverFacts.ts';
import { guestDataTb, readGuests, serversRun } from './guestLoad.ts';
import { isOver, sizeGb, stillToCome } from './moves.ts';
import { mainSpace } from './storageCapacity.ts';
import { cephFill, cephLimit } from './storageFill.ts';

/**
 * Whether the guests fit on the main storage, with everything that is still to come: the page of the
 * guests, the design check and whoever plans a move get the same answer. In round 30 two of them
 * counted by themselves, one with what the servers say and one without it. Pure.
 */
export interface GuestSpace {
  /** `servers`: they say how large it is and what is on it. `design`: nobody was read. */
  from: 'servers' | 'design';
  /** The storage; '' = of the design. */
  id: string;
  /** All of it, and how far it should be filled: what a failure needs stays free. */
  totalTb: number;
  limitTb: number;
  /** There now: as the servers measure it, else as large as the disks of the guests are. */
  usedTb: number;
  /** As large as the disks of the guests that are there can get: thin ones fill up by and by. */
  promisedTb: number;
  /** Planned guests, the VMs of an old platform that have not moved yet, and those no read has seen. */
  comesTb: number;
  /** What the design works out for it, where the servers say how large it is; else null. */
  designTb: number | null;
  /** How many of these VMs are not here yet, and how large they are. */
  moves: { count: number; tb: number };
  /** What may still be given away, up to the limit, before what comes. */
  freeTb: number;
  /**
   * `thin`: as long as the disks do not fill up. `over`: it fits, and nothing may fail then.
   * `full`: it does not.
   */
  fits: 'well' | 'thin' | 'over' | 'full';
}

const TB = (gb: number) => (gb * 2 ** 30) / 1e12;

/**
 * The servers say that Ceph holds something else than the design works out from its disks: one of the two
 * is wrong, and nobody can say whether there is room before it is known which (round 32). null = they agree.
 */
export function sizesApart(
  config: ProjectConfig,
  servers: Record<string, ServerFacts>,
): { id: string; realTb: number; designTb: number } | null {
  const fill = serversRun(config, servers) ? cephFill(servers) : null;
  const designTb = mainSpace(config)?.usableTb ?? 0;
  if (!fill || designTb <= 0) return null;
  const realTb = fill.totalBytes / 1e12;
  return Math.abs(realTb / designTb - 1) > 0.2 ? { id: fill.id, realTb, designTb } : null;
}

export function guestSpace(
  config: ProjectConfig,
  guests: readonly Guest[],
  servers: Record<string, ServerFacts>,
  moves: readonly Move[] = [],
): GuestSpace | null {
  const live = readGuests(config, servers);
  const there = new Set(live?.guests.map((g) => g.id));
  const coming = stillToCome(moves, new Set([...there, ...guests.map((g) => g.id)]));
  // Of one that went back a copy is still here, switched off, and the next try makes another (round 32).
  const copies = coming.filter(
    (m) => m.state === 'back' && (!live || (m.day ?? '') >= live.readAt.slice(0, 10)),
  );
  const movesTb = TB([...coming, ...copies].reduce((n, m) => n + sizeGb(m), 0));
  const open = coming.filter((m) => !isOver(m));
  const of = (x: Omit<GuestSpace, 'fits' | 'moves' | 'freeTb'>): GuestSpace => {
    // Only with something that comes: a cluster that runs may promise more than it has.
    const base = x.comesTb > 0 ? Math.max(x.usedTb, x.promisedTb) : x.usedTb;
    const all = x.usedTb + x.comesTb;
    const fits = all > x.totalTb ? 'full' : all > x.limitTb ? 'over' : base + x.comesTb > x.limitTb ? 'thin' : 'well'; // prettier-ignore
    const moves = { count: open.length, tb: TB(open.reduce((n, m) => n + sizeGb(m), 0)) };
    return { ...x, moves, freeTb: Math.max(0, x.limitTb - base), fits };
  };
  const limit = cephLimit(config);
  const fill = serversRun(config, servers) && limit !== null ? cephFill(servers) : null;
  if (fill && limit !== null) {
    const totalTb = fill.totalBytes / 1e12;
    const disks = (list: readonly Guest[]) =>
      TB(
        list
          .flatMap((g) => [{ storage: g.storage, sizeGb: g.diskGb }, ...g.disks])
          .filter((d) => (d.storage || fill.id) === fill.id)
          .reduce((n, d) => n + d.sizeGb, 0),
      );
    const mine = guests.filter((g) => !g.draft);
    return of({
      ...{ from: 'servers', id: fill.id, totalTb, limitTb: limit * totalTb },
      usedTb: fill.share * totalTb,
      promisedTb: disks(mine.filter((g) => there.has(g.id))),
      comesTb: movesTb + disks(mine.filter((g) => !g.seen && !there.has(g.id))),
      designTb: mainSpace(config)?.usableTb || null,
    });
  }
  const space = mainSpace(config);
  if (!space || space.usableTb <= 0) return null;
  const all = guestDataTb(guests, config, live, moves);
  const usedTb = Math.max(0, all - movesTb);
  return of({
    ...{ from: 'design', id: '', totalTb: space.usableTb, limitTb: space.recommendedTb },
    ...{ usedTb, promisedTb: usedTb, comesTb: movesTb, designTb: null },
  });
}
