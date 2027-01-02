// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import type { StoredBackups } from '../model/backupFacts.ts';
import type { ProjectConfig, ProjectData } from '../model/schema.ts';
import { currentReads, type LiveGuest, type ServerFacts } from '../model/serverFacts.ts';
import { liveGuests } from './guestCompare.ts';
import { isTestCopy } from './testCopy.ts';
import { newestBackup, storedBackups, type GuestBackup } from './storedBackups.ts';

/**
 * How each guest is backed up: whether a job has it, and what its newest backup is worth. The one
 * place that says so; the pages, the readiness for a loss, the services and the checks before a
 * change all ask here, so that they cannot tell different things. Pure.
 */

const DAY = 86_400;
/** Jobs run daily or weekly: with a day to spare, an older backup means that one is missing. */
export const OLD_DAYS = 8;
/** Where the job runs every day. */
export const LATE_DAYS = 2;
/** One run takes no longer; an older backup is of the run before. */
const RUN_HOURS = 16;
/** Within one run, the next guest is saved sooner than this. */
const GAP_HOURS = 6;

export const isDaily = (schedule: string): boolean =>
  /^(daily|(\*-\*-\* )?\d{1,2}:\d{2}(:\d{2})?)$/.test(schedule.trim());

/** What the newest backup of a guest is worth; `late`: a night was missed. */
export type BackupWorth =
  | 'good'
  /** Sound as far as anybody knows: nothing has checked it. */
  | 'unchecked'
  | 'late'
  | 'old'
  | 'damaged'
  | 'none'
  /** No storage for backups was read. */
  | 'unknown';

export function worthOf(
  stored: readonly StoredBackups[] | null,
  id: number,
  /** Milliseconds. */
  now: number,
  daily = false,
): BackupWorth {
  if (!stored?.length) return 'unknown';
  const b = newestBackup(stored, id);
  if (!b) return 'none';
  if (b.verified === false) return 'damaged';
  const age = now / 1000 - b.newest;
  if (age > OLD_DAYS * DAY) return 'old';
  if (daily && age > LATE_DAYS * DAY) return 'late';
  return b.verified === null ? 'unchecked' : 'good';
}

/** Of no use after a loss. */
export const isUseless = (w: BackupWorth): boolean =>
  w === 'none' || w === 'damaged' || w === 'old';

/**
 * Nothing would bring it back: no backup, a damaged or an old one, or in no job and nobody knows of
 * any. The same everywhere: in the papers, for the case of a loss, and in the steps of a change.
 */
export const wouldBeLost = (c: Pick<GuestCover, 'worth' | 'job'>): boolean =>
  isUseless(c.worth) || (c.job === false && c.worth === 'unknown');

/** There is a backup that brings it back, whether a job made it or a person. */
export const hasOne = (c: Pick<GuestCover, 'worth'>): boolean =>
  c.worth !== 'unknown' && !isUseless(c.worth);

export interface GuestCover {
  guest: LiveGuest;
  /** Whether a backup job has it; null = no read tells. */
  job: boolean | null;
  newest: GuestBackup | null;
  worth: BackupWorth;
  /** Full days since the newest one; null = there is none. */
  days: number | null;
  /** The last run on its server failed, and its newest backup is from before that. */
  missed: boolean;
  /** The server whose run missed it: it can run on another one by now. '' = none did. */
  missedOn: string;
  /** Disks its job leaves out. */
  without: readonly string[];
}

type Run = NonNullable<ServerFacts['backups']>[number];

/**
 * The last run of the backup jobs on a server. A backup somebody made of one guest says nothing about
 * the night: it counts only for its guest, and only when it failed. A server whose jobs have a
 * single guest each names it in every run, so then the newest of those counts.
 */
export function lastRun(
  read: Pick<ServerFacts, 'backups'> | undefined,
  /** The guests on it that are in a job. */
  covered: readonly number[],
): Run | undefined {
  const all = read?.backups ?? [];
  const night = all.find((b) => b.guest === null);
  if (night?.result === 'failed') return night;
  const since = all.filter((b) => b.guest !== null && (!night || b.end > night.end));
  const ofEach = since.filter((b, i) => since.findIndex((x) => x.guest === b.guest) === i);
  const bad = ofEach.find((b) => b.result === 'failed' && covered.includes(b.guest!));
  return bad ?? night ?? ofEach.find((b) => covered.includes(b.guest!)) ?? all[0];
}

/** The guests of a server that a job has. */
const inJobs = (guests: readonly LiveGuest[], host: string): number[] =>
  guests.flatMap((g) => (g.node === host && g.check?.backup ? [g.id] : []));

/** What the last run of the jobs left on a server, for everybody who says something about it. */
export interface NightRun {
  run: Run;
  /** Guests whose newest backup is from before the run that failed. */
  missed: GuestCover[];
  /** It failed, but each guest it should have saved has a newer backup by now. */
  caughtUp: boolean;
}
export function nightRun(read: ServerFacts, cover: readonly GuestCover[]): NightRun | null {
  const here = cover.filter((c) => c.guest.node === read.host);
  const run = lastRun(
    read,
    here.flatMap((c) => (c.job ? [c.guest.id] : [])),
  );
  if (!run) return null;
  const missed = cover.filter((c) => c.missedOn === read.host);
  const mine = here.filter((c) => c.job);
  const later = (read.backups ?? []).some((b) => b.guest !== null && b.result !== 'failed' && b.end > run.end); // prettier-ignore
  const caughtUp = run.result === 'failed' && missed.length === 0 && later && mine.length > 0 && mine.every((c) => c.newest !== null); // prettier-ignore
  return { run, missed, caughtUp };
}

/** Each of these guests, by what the reads say. */
export function coverOf(
  guests: readonly LiveGuest[],
  reads: readonly ServerFacts[],
  now: number,
  schedule = '',
): GuestCover[] {
  const stored = storedBackups(reads);
  const daily = isDaily(schedule);
  /** When the failed run of a server began, by the first guest it saved. */
  const beganAt = (host: string, end: number): number | null => {
    const saved = guests.flatMap((g) => {
      const b = g.node === host && g.check?.backup && stored ? newestBackup(stored, g.id) : null;
      return b && b.newest <= end && end - b.newest <= RUN_HOURS * 3600 ? [b.newest] : [];
    });
    // Of several, one that is hours before the rest was saved by hand.
    const sorted = saved.toSorted((a, b) => b - a);
    const gap = sorted.findIndex((t, i) => i > 0 && sorted[i - 1]! - t > GAP_HOURS * 3600);
    const run = gap < 0 ? sorted : sorted.slice(0, gap);
    return run.length > 1 || gap > 0 ? run.at(-1)! : null;
  };
  const runs = new Map(reads.map((f) => [f.host, lastRun(f, inJobs(guests, f.host))]));
  const begins = new Map([...runs].map(([host, r]) => [host, r?.result === 'failed' ? beganAt(host, r.end) : null])); // prettier-ignore
  /**
   * Guests are moved for maintenance: the server they run on now ended its night well, and had nothing
   * to do with them. Another one failed since their newest backup, and that one is as old as the night
   * before it: then they are the ones it missed (round 28).
   */
  const missedElsewhere = (guest: LiveGuest, newest: number): string => {
    const own = runs.get(guest.node);
    const savedHere = own && own.guest === null && newest >= own.end - RUN_HOURS * 3600;
    if (savedHere) return '';
    return (
      [...runs].find(([host, r]) => {
        if (host === guest.node || r?.result !== 'failed' || r.guest !== null) return false;
        const since = (begins.get(host) ?? r.end - RUN_HOURS * 3600) - newest;
        const ofDay = since % DAY;
        return since > 0 && since <= 7 * DAY && Math.min(ofDay, DAY - ofDay) <= RUN_HOURS * 3600;
      })?.[0] ?? ''
    );
  };
  return guests.map((guest) => {
    const newest = stored && newestBackup(stored, guest.id);
    const last = runs.get(guest.node);
    const failed = last?.result === 'failed' && (last.guest === null || last.guest === guest.id);
    const here = Boolean(failed && guest.check?.backup && newest && newest.newest < (begins.get(guest.node) ?? last!.end - RUN_HOURS * 3600)); // prettier-ignore
    const missedOn = here ? guest.node : guest.check?.backup && newest ? missedElsewhere(guest, newest.newest) : ''; // prettier-ignore
    return {
      ...{ guest, job: guest.check?.backup ?? null, newest },
      worth: worthOf(stored, guest.id, now, daily),
      days: newest ? Math.max(0, Math.floor((now / 1000 - newest.newest) / DAY)) : null,
      ...{ missed: missedOn !== '', missedOn },
      without: guest.check?.noBackup ?? [],
    };
  });
}

/** The guests that are on the servers; null = no read lists them. */
export const guestsRead = (reads: readonly ServerFacts[]): readonly LiveGuest[] | null =>
  liveGuests(Object.fromEntries(reads.entries()), 0)?.guests.filter((g) => !isTestCopy(g)) ?? null;

/**
 * Guests of a dead server that is being replaced, from when its folder is gone until they are back:
 * no server names them, and what there is of them is on its old disks. Pure.
 */
export function onOldDisks({
  change,
  guests,
  servers,
}: Partial<Pick<ProjectData, 'change' | 'guests'>> & Pick<ProjectData, 'servers'>): LiveGuest[] {
  if (change?.repair?.kind !== 'server') return [];
  const began = Date.parse(change.startedAt) || 0;
  const reads = Object.values(currentReads(servers)).filter((f) => Date.parse(f.collectedAt) >= began); // prettier-ignore
  const there = guestsRead(reads);
  if (!there) return [];
  const known = new Set(there.map((g) => g.id));
  const wanted = guests && new Set(guests.map((g) => g.id));
  return (change.known?.guests ?? []).filter((g) => !known.has(g.id) && wanted?.has(g.id) !== false); // prettier-ignore
}

/** Every guest that is on the servers; null = no read tells which there are. */
export function guestCover(
  config: ProjectConfig,
  servers: Record<string, ServerFacts>,
  clock: number,
  /** The project, where a repair is open: guests that no server names any more count as well. */
  project?: Partial<Pick<ProjectData, 'change' | 'guests'>>,
): GuestCover[] | null {
  const reads = Object.values(currentReads(servers));
  const now = asOf(reads, clock);
  const guests = guestsRead(reads);
  return guests && coverOf([...guests, ...onOldDisks({ servers, ...project })], reads, now, config.backup.schedule); // prettier-ignore
}

/**
 * Until when the age of a backup counts: today, as long as the read is fresh. What ran since an old
 * read nobody knows, so there it counts to the read, or every backup would seem to be missing.
 */
export function asOf(reads: readonly Pick<ServerFacts, 'collectedAt'>[], clock: number): number {
  const newest = Math.max(0, ...reads.map((f) => Date.parse(f.collectedAt) || 0));
  return newest > 0 && clock - newest > DAY * 1000 ? newest : clock;
}

/** Something is wrong with how it is backed up. */
export const needsBackup = (c: GuestCover): boolean =>
  c.job === false || c.missed || isUseless(c.worth) || c.worth === 'late';

const WEIGHT: Record<BackupWorth, number> = {
  ...{ none: 0, damaged: 1, old: 3, late: 4 },
  ...{ unknown: 5, unchecked: 6, good: 7 },
};
/** Whoever would be lost comes first. */
export const byNeed = (a: GuestCover, b: GuestCover): number => {
  const weight = (c: GuestCover) =>
    Math.min(WEIGHT[c.worth], c.job === false ? 2 : c.missed ? 3 : 9);
  return (
    weight(a) - weight(b) ||
    a.guest.name.localeCompare(b.guest.name, 'en', { numeric: true }) ||
    a.guest.id - b.guest.id
  );
};
