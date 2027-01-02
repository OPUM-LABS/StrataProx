// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import type { Guest } from '../model/guests.ts';
import type { ProjectConfig } from '../model/schema.ts';
import type { LiveGuest, ServerFacts } from '../model/serverFacts.ts';
import { findLive, liveGuests, sameKind } from './guestCompare.ts';

/**
 * Whom high availability is to watch: what somebody has chosen in the project, and what the servers
 * do. Until round 32 each read put the second in the place of the first. Pure.
 */

/** What the servers say about it; undefined = no read tells. */
const onServers = (g: Guest, live: readonly LiveGuest[]): boolean | undefined => {
  const found = findLive(g, live);
  return found && sameKind(g, found) ? found.check?.ha : undefined;
};

const asLive = (guests: readonly Guest[], live: readonly LiveGuest[]): Guest[] => {
  const next = guests.map((g) => {
    const ha = g.draft ? undefined : onServers(g, live);
    return ha === undefined || ha === g.ha ? g : { ...g, ha };
  });
  return next.some((g, i) => g !== guests[i]) ? next : (guests as Guest[]);
};

const livingIn = (config: ProjectConfig, servers: Record<string, ServerFacts>) =>
  liveGuests(servers, config.cluster.nodeCount)?.guests ?? [];

/** As HA is on the servers: what a change of it began with, and what it goes back to. */
export const haAsRead = (
  guests: readonly Guest[],
  config: ProjectConfig,
  servers: Record<string, ServerFacts>,
): Guest[] => asLive(guests, livingIn(config, servers));

/**
 * After a read during a change that switches HA on or off. What somebody has chosen stays; only
 * where nobody has, the project follows the servers: they were given the guests the plan proposed.
 */
export function haAfterRead(
  guests: readonly Guest[],
  config: ProjectConfig,
  servers: Record<string, ServerFacts>,
  wasOn: boolean,
): Guest[] {
  const on = config.cluster.haRequired;
  if (on === wasOn || (on && guests.some((g) => g.ha && !g.draft))) return guests as Guest[];
  return haAsRead(guests, config, servers);
}

/** Whom it is to watch from now on, and whom no more, between two states of the project. */
export function watchedSince(
  was: readonly Guest[],
  now: readonly Guest[],
): { on: Guest[]; off: Guest[] } {
  const before = new Map(was.map((g) => [g.id, g.ha]));
  const all = now.filter((g) => !g.draft && before.has(g.id) && before.get(g.id) !== g.ha);
  return { on: all.filter((g) => g.ha), off: all.filter((g) => !g.ha) };
}

/** On a cluster where HA runs: a guest is chosen for it, or taken out, and the servers do not know. */
export function haIsPending(
  guests: readonly Guest[],
  config: ProjectConfig,
  servers: Record<string, ServerFacts>,
): boolean {
  if (!config.meta.running || !config.cluster.haRequired) return false;
  const { on, off } = watchedSince(haAsRead(guests, config, servers), guests);
  return on.length + off.length > 0;
}
