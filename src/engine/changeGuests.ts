// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import type { Guest } from '../model/guests.ts';

export interface GuestsBack {
  /** The guests once the change is cancelled. */
  guests: Guest[];
  /** Planned during the change, and nowhere on the servers: they go. */
  dropped: string[];
  /** Changed or removed during the change: they are as before again. */
  restored: string[];
}

const nameOf = (g: Guest) => (g.name ? `${g.name} (${g.id})` : String(g.id));
const plain = (g: Guest) => JSON.stringify({ ...g, seen: undefined });

/** Guests that are planned or changed in the open change: what differs there is wanted. Pure. */
export function changedSince(
  now: readonly Guest[],
  before: readonly Guest[] | undefined,
): ReadonlySet<number> {
  // Begun before the guests were kept, or only looked at: nobody can say that one was edited.
  if (!before) return new Set();
  const was = new Map(before.map((g) => [g.id, plain(g)]));
  return new Set(now.filter((g) => was.get(g.id) !== plain(g)).map((g) => g.id));
}

/** Of these, the ones that have to be shut down for it: HA, the start with the server and words need no restart. */
export function restartedSince(
  now: readonly Guest[],
  before: readonly Guest[] | undefined,
): number {
  const quiet = (g: Guest): Guest => ({ ...g, ha: false, onboot: false, name: '', purpose: undefined }) as unknown as Guest; // prettier-ignore
  return changedSince(now.map(quiet), before?.map(quiet)).size;
}

/**
 * The guests as they were when the change began. What the servers have since then stays: a guest
 * that was created there is no plan any more. Pure.
 */
export function guestsBack(
  now: readonly Guest[],
  before: readonly Guest[] | undefined,
): GuestsBack {
  if (!before) return { guests: [...now], dropped: [], restored: [] };
  const ids = new Set(before.map((g) => g.id));
  const byId = new Map(now.map((g) => [g.id, g]));
  const since = now.filter((g) => !ids.has(g.id));
  const there = since.filter((g) => g.seen === true || g.adopted);
  const back = before.map((g) => {
    const seen = byId.get(g.id)?.seen ?? g.seen;
    return seen === g.seen ? g : { ...g, seen };
  });
  return {
    guests: [...back, ...there],
    dropped: since.filter((g) => !there.includes(g)).map(nameOf),
    restored: before
      .filter((g) => !byId.has(g.id) || plain(byId.get(g.id)!) !== plain(g))
      .map(nameOf),
  };
}
