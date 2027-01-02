// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import type { ProjectData } from '../model/schema.ts';
import type { ProjectCard } from './projectCard.ts';
import { homeEvents, newestFirst, type HomeEvent } from './projectHome.ts';

/** How a customer stands, from the cards of their projects. Pure. */

/**
 * `needs`: something is wrong, due or begun in a cluster of theirs. `unknown`: nobody read one of
 * them lately, so nothing can be said. `planned`: none of them runs yet.
 */
export type Standing = 'needs' | 'unknown' | 'well' | 'planned' | 'empty';

export const needsSomebody = (c: ProjectCard): boolean =>
  c.inUse && c.problems + c.due + c.rounds.length + c.left.length > 0;

/** How many of the projects need somebody. */
export const customerNeeds = (cards: readonly ProjectCard[]): number =>
  cards.filter(needsSomebody).length;

export function standingOf(cards: readonly ProjectCard[]): Standing {
  if (cards.length === 0) return 'empty';
  if (cards.some(needsSomebody)) return 'needs';
  const running = cards.filter((c) => c.inUse);
  if (running.length === 0) return 'planned';
  return running.some((c) => c.readAt === '' || c.stale || c.unknown > 0) ? 'unknown' : 'well';
}

export interface CustomerEvent {
  project: { id: string; name: string };
  event: HomeEvent;
}
/** What happened last in all of their projects, the newest first. */
export function customerEvents(
  projects: readonly { id: string; name: string; data: ProjectData }[],
): CustomerEvent[] {
  const of = new Map<HomeEvent, CustomerEvent['project']>();
  for (const { id, name, data } of projects)
    for (const e of homeEvents(data)) of.set(e, { id, name });
  return newestFirst([...of.keys()]).map((event) => ({ event, project: of.get(event)! }));
}
