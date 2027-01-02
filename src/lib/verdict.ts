// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { LINE_HELP, type HelpId, type Urgency } from '../engine/lineHelp.ts';
import type { CheckLine } from '../engine/verifyServers.ts';

/** How something stands at a glance: by colour, and always in words too. */
export type Level = 'good' | 'warn' | 'bad' | 'unknown';

/** Faults that keep guests from running or being controlled; the rest is a risk, not a stop. */
const STANDS = new Set<HelpId>(['notQuorate']);

export interface Verdict {
  level: Level;
  says: 'unknown' | 'stands' | 'now' | 'today' | 'week' | 'mostly' | 'good';
  counts: Record<Urgency, number>;
  due: number;
}

export const urgencyOf = (l: CheckLine): Urgency => (l.help ? LINE_HELP[l.help] : 'today');

const RANK: Record<Urgency, number> = { now: 0, today: 1, week: 2 };
/** What cannot wait first; otherwise as they came. */
export const byUrgency = (lines: readonly CheckLine[]): CheckLine[] =>
  [...lines].sort((a, b) => RANK[urgencyOf(a)] - RANK[urgencyOf(b)] || Number(b.help === 'backupFailed') - Number(a.help === 'backupFailed')); // prettier-ignore

/**
 * The one sentence a morning begins with: does the cluster run, and does something need me? Good
 * only when everything was read, and never after a read that is old or failed. Pure.
 */
export function verdictOf({
  problems,
  warnings,
  critical = 0,
  due,
  unknown,
  doubt,
}: {
  problems: readonly CheckLine[];
  /** Warnings about the running servers, such as a worn SSD: none of them is for this minute. */
  warnings: number;
  /** Critical findings of the design that nobody has accepted. */
  critical?: number;
  /** Tasks that are due. */
  due: number;
  /** Things the last read could not tell. */
  unknown: number;
  /** Not read, too long ago, or the last attempt failed. */
  doubt: boolean;
}): Verdict {
  const counts = { now: 0, today: critical, week: warnings };
  for (const l of problems) counts[urgencyOf(l)] += 1;
  const of = (level: Level, says: Verdict['says']): Verdict => ({ level, says, counts, due });
  if (doubt) return of('unknown', 'unknown');
  if (problems.some((l) => l.help && STANDS.has(l.help))) return of('bad', 'stands');
  if (counts.now > 0) return of('bad', 'now');
  if (counts.today > 0) return of('warn', 'today');
  if (counts.week + due > 0) return of('warn', 'week');
  return unknown > 0 ? of('good', 'mostly') : of('good', 'good');
}
