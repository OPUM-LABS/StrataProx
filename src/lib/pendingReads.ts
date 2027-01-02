// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import type { ActivityItem } from './serviceTypes.ts';

/**
 * Where a read goes: into the design, where somebody decides on each difference, or into the
 * project as the newest state of its servers.
 */
export type Into = 'design' | 'state';

interface Pending {
  project: string;
  into: Into;
  /** What was known of it then: an earlier read of the same machine is not the one. */
  before: ReadonlySet<string>;
}
/** Reads that were started in this tab, by connection, with the project they are for. */
const pending = new Map<string, Pending>();

export const startedRead = (
  server: string,
  project: string,
  into: Into,
  known: readonly ActivityItem[] = [],
): void => void pending.set(server, { project, into, before: new Set(known.map((i) => i.id)) });

/** It was not taken by the service: nothing comes of it. */
export const notStarted = (server: string): void => void pending.delete(server);

export interface EndedRead {
  server: string;
  project: string;
  into: Into;
  ok: boolean;
}

/** Reads that have ended and that nobody has taken in, each once. */
export function endedReads(items: readonly ActivityItem[]): EndedRead[] {
  return [...pending].flatMap(([server, { project, into, before }]) => {
    const mine = items.filter((i) => i.kind === 'read' && i.server === server && !before.has(i.id));
    if (mine.length === 0 || mine.some((i) => i.end === undefined)) return [];
    pending.delete(server);
    return [{ server, project, into, ok: mine[0]!.state === 'done' }];
  });
}
