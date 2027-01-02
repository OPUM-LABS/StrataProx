// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { MESSAGES } from '../i18n/messages.ts';
import type { Locale } from '../i18n/types.ts';
import type { ProjectData } from '../model/schema.ts';
import { openRounds } from './openRounds.ts';
import { localDay } from './routines.ts';

/**
 * What was begun and does not go on: for the nightly report, a line, never a message of its own.
 * How soon depends on what the cluster is like meanwhile. Whoever goes on hears nothing, as each
 * step sets the clock back. Prepared changes are never told: they are there to wait. Pure.
 */

/** Days until it is told, and from then on every so many days. */
export const STALLED = {
  /** A server may be empty, and Ceph told not to repair itself. */
  round: { first: 1, again: 3 },
  /** The servers are between two states. */
  begun: { first: 3, again: 7 },
  /** Nothing was done on the servers yet. */
  planned: { first: 14, again: 28 },
  /** The old VM waits, switched off, and nobody has said that the new one works. */
  move: { first: 7, again: 7 },
} as const;

const DAY = 86_400_000;
const daysFrom = (from: string, to: string) =>
  Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / DAY);
const dayOf = (at: string) => (at.length === 10 ? at : localDay(new Date(at)));

/** How often it was due to be told until now: part of the key, so that each time is news. */
function times(since: string, today: string, { first, again }: { first: number; again: number }) {
  const days = daysFrom(since, today);
  return days < first ? 0 : 1 + Math.floor((days - first) / again);
}

/** Ticked steps of the open change. */
export const changeSteps = (ticks: Record<string, boolean>): number =>
  Object.entries(ticks).filter(([k, v]) => v && k.startsWith('change.')).length;

export function stalled(
  p: ProjectData,
  now: Date,
  locale: Locale,
  dayText: (day: string) => string,
): { key: string; text: string }[] {
  const t = MESSAGES[locale].projects.stalled;
  const today = localDay(now);
  const out: { key: string; text: string }[] = [];
  const say = (
    key: string,
    since: string,
    how: { first: number; again: number },
    text: (days: number) => string,
  ) => {
    // prettier-ignore
    const n = times(since, today, how);
    if (n > 0)
      out.push({ key: `stalled:${key}:${since}:${n}`, text: text(daysFrom(since, today)) });
  };
  const titles = MESSAGES[locale].output.operation.rounds.titles;
  for (const [kind, round] of [
    ['updateRound', p.updateRound],
    ['nicRound', p.nicRound],
  ] as const) {
    // prettier-ignore
    if (!round) continue;
    const r = openRounds({ config: p.config, change: p.change, [kind]: round })[0]!;
    const last = [round.since, ...Object.values(round.done)].sort().at(-1)!;
    say(kind, dayOf(last), STALLED.round, (days) => t.round(titles[r.kind], r.name, days));
  }
  const { change } = p;
  if (change) {
    const done = changeSteps(p.checklistState);
    const waits = change.waitUntil;
    if (waits && waits > today) {
      // Somebody said what it waits for: until then there is nothing to remind of.
    } else if (waits && daysFrom(waits, today) === 0) {
      out.push({ key: `stalled:wait:${waits}`, text: t.waited(change.name, change.waitFor ?? '') });
    } else {
      const since = [dayOf(change.startedAt), change.touched ?? '', waits ?? ''].sort().at(-1)!;
      say('change', since, done > 0 ? STALLED.begun : STALLED.planned, (days) =>
        t.change(change.name, dayText(dayOf(change.startedAt)), done, days),
      );
    }
  }
  const open = (p.moves ?? []).filter((m) => m.state === 'moved' && m.day);
  if (open.length > 0) {
    const since = open.map((m) => m.day!).sort()[0]!;
    say('moves', since, STALLED.move, (days) => t.moves(open.map((m) => m.name).join(', '), days));
  }
  return out;
}
