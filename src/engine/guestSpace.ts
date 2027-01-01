import type { Guest } from '../model/guests.ts';
import type { Move, ProjectConfig } from '../model/schema.ts';
import type { ServerFacts } from '../model/serverFacts.ts';
import { guestDataTb, readGuests, serversRun } from './guestLoad.ts';
import { sizeGb, stillToCome } from './moves.ts';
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
  /** Planned guests, and the VMs of an old platform that have not moved yet. */
  comesTb: number;
  /** How many of these VMs there are, and how large they are. */
  moves: { count: number; tb: number };
  /** `over`: it fits, and nothing may fail then. `full`: it does not. */
  fits: 'well' | 'over' | 'full';
}

const TB = (gb: number) => (gb * 2 ** 30) / 1e12;

export function guestSpace(
  config: ProjectConfig,
  guests: readonly Guest[],
  servers: Record<string, ServerFacts>,
  moves: readonly Move[] = [],
): GuestSpace | null {
  const live = readGuests(config, servers);
  const there = new Set(live?.guests.map((g) => g.id));
  const coming = stillToCome(moves, new Set([...there, ...guests.map((g) => g.id)]));
  const movesTb = TB(coming.reduce((n, m) => n + sizeGb(m), 0));
  const of = (x: Omit<GuestSpace, 'fits' | 'moves'>): GuestSpace => {
    const all = x.usedTb + x.comesTb;
    const fits = all > x.totalTb ? 'full' : all > x.limitTb ? 'over' : 'well';
    return { ...x, moves: { count: coming.length, tb: movesTb }, fits };
  };
  const limit = cephLimit(config);
  const fill = serversRun(config, servers) && limit !== null ? cephFill(servers) : null;
  if (fill && limit !== null) {
    const totalTb = fill.totalBytes / 1e12;
    const planned = guests
      .filter((g) => !g.draft && !g.seen && !there.has(g.id))
      .flatMap((g) => [{ storage: g.storage, sizeGb: g.diskGb }, ...g.disks])
      .filter((d) => (d.storage || fill.id) === fill.id);
    return of({
      ...{ from: 'servers', id: fill.id, totalTb, limitTb: limit * totalTb },
      usedTb: fill.share * totalTb,
      comesTb: movesTb + TB(planned.reduce((n, d) => n + d.sizeGb, 0)),
    });
  }
  const space = mainSpace(config);
  if (!space || space.usableTb <= 0) return null;
  const all = guestDataTb(guests, config, live, moves);
  return of({
    ...{ from: 'design', id: '', totalTb: space.usableTb, limitTb: space.recommendedTb },
    ...{ usedTb: Math.max(0, all - movesTb), comesTb: movesTb },
  });
}
