// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { DEFAULT_TIMES, pbsJobs, timesOf, usesPbs } from '../model/backupTargets.ts';
import type { BackupServerFacts } from '../model/backupFacts.ts';
import type { ProjectConfig } from '../model/schema.ts';
import { ownDatastore } from './backupServerView.ts';

/**
 * The night of a backup server: the backups come, the old ones go, their space gets free, and the
 * copy elsewhere fetches what is new. In another order each of them works on yesterday's state,
 * and two at once slow each other down. Pure.
 */

export type NightStep = 'backup' | 'prune' | 'gc' | 'sync';
export interface NightTime {
  what: NightStep;
  at: string;
}

const DAY = 24 * 60;
/** Two that begin closer together than this are likely to run at the same time. */
export const NIGHT_GAP = 60;

/** The time of day of a schedule in minutes; null = several times a day, or none that is plain. */
export function minutesOf(schedule: string): number | null {
  const m = /^(?:[^:]*\s)?(\d{1,2}):(\d{2})(?::00)?$/.exec(schedule.trim());
  if (!m) return null;
  const at = Number(m[1]) * 60 + Number(m[2]);
  return Number(m[1]) < 24 && Number(m[2]) < 60 ? at : null;
}

/** So many minutes after a schedule, on the same days; one that is not plain stays as it is. */
export function later(schedule: string, minutes: number): string {
  const at = minutesOf(schedule);
  if (at === null) return schedule;
  const then = (at + minutes) % DAY;
  const time = `${String(Math.floor(then / 60)).padStart(2, '0')}:${String(then % 60).padStart(2, '0')}`;
  return schedule.trim().replace(/\d{1,2}:\d{2}(?::00)?$/, time);
}

/**
 * The steps in the order they run, beginning with the backups. Of a cluster that was read only
 * its backup server knows the times; null = they are not known.
 */
export function backupNight(config: ProjectConfig, facts?: BackupServerFacts): NightTime[] | null {
  if (!usesPbs(config)) return null;
  const jobs = pbsJobs(config);
  const first = jobs.find((j) => j.all) ?? jobs[0];
  if (!first) return null;
  const copies = config.backup.offsiteCopy;
  let steps: NightTime[];
  if (config.meta.running && !config.backup.times) {
    const store = facts && ownDatastore(config, facts);
    if (!store) return null;
    const at = (kind: 'prune' | 'gc' | 'sync') =>
      facts.jobs.find((j) => j.kind === kind && j.store === store.name && j.schedule)?.schedule;
    steps = (['prune', 'gc', 'sync'] as const).flatMap((what) => {
      const when = at(what);
      return when ? [{ what, at: when }] : [];
    });
    if (steps.length === 0) return null;
  } else {
    const t = timesOf(config);
    steps = [
      { what: 'prune', at: t.prune },
      { what: 'gc', at: t.gc },
      ...(copies ? [{ what: 'sync' as const, at: t.sync }] : []),
    ];
  }
  const start = minutesOf(first.schedule) ?? 0;
  const after = (at: string) => ((minutesOf(at) ?? 0) - start + DAY) % DAY;
  return [
    { what: 'backup', at: first.schedule },
    ...steps.toSorted((a, b) => after(a.at) - after(b.at)),
  ];
}

const ORDER: NightStep[] = ['backup', 'prune', 'gc', 'sync'];

export interface NightProblem {
  kind: 'order' | 'close';
  /** The one that comes first now, and the one after it. */
  first: NightTime;
  second: NightTime;
}

/** What is wrong with the night; null = nothing, or its times are not plain ones. */
export function nightProblem(night: NightTime[] | null): NightProblem | null {
  if (!night || night.some((s) => minutesOf(s.at) === null)) return null;
  for (let i = 1; i < night.length; i++) {
    const [first, second] = [night[i - 1]!, night[i]!];
    const gap = (minutesOf(second.at)! - minutesOf(first.at)! + DAY) % DAY;
    if (gap < NIGHT_GAP) return { kind: 'close', first, second };
    if (ORDER.indexOf(second.what) < ORDER.indexOf(first.what))
      return { kind: 'order', first, second };
  }
  const last = night.at(-1)!;
  const round = (minutesOf(night[0]!.at)! - minutesOf(last.at)! + DAY) % DAY;
  return night.length > 1 && round < NIGHT_GAP
    ? { kind: 'close', first: last, second: night[0]! }
    : null;
}

/** Times nobody changed: the design says what StrataProx sets up anyway. */
export const usualTimes = (config: ProjectConfig): boolean =>
  Object.entries(timesOf(config)).every(([k, v]) => DEFAULT_TIMES[k as 'gc'] === v);
