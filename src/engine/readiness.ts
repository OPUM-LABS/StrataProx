// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { checkOfRunning } from './designCheck.ts';
import { backupsAway } from '../model/backupTargets.ts';
import { derive } from '../model/derive.ts';
import type { ProjectData } from '../model/schema.ts';
import { currentReads, noGuestsYet, type LiveGuest } from '../model/serverFacts.ts';
import type { BackupStanding } from '../lib/backupTypes.ts';
import { runningState } from '../lib/operation.ts';
import { offsiteCopy } from './backupState.ts';
import { guestCover, nightRun, wouldBeLost } from './guestCover.ts';

/**
 * What would be missing if the whole cluster were lost today (PLAN.md, “Rebuild after a loss”,
 * round 4). Some of it a read or the design tells; what only a person knows, someone confirms
 * with a date (`ready` in the project). Pure.
 */

export const READY_IDS = [
  /** A recent read of the servers, to go back to. */
  'reads',
  'guests',
  /** A copy of the backups that the loss does not take along. */
  'offsite',
  'key',
  /** The backup of StrataProx itself, with every project and every kept night. */
  'self',
  /** The rescue file, outside the cluster. */
  'file',
  /** Passwords, firewall rules, users: what StrataProx never has. */
  'notes',
  /** The emergency sheet on paper, for when nothing else answers. */
  'sheet',
  'rehearsal',
] as const;
export type ReadyId = (typeof READY_IDS)[number];
/** What someone confirms, or does here, with a date. */
export type ReadyDate = Extract<
  ReadyId,
  'guests' | 'key' | 'file' | 'notes' | 'sheet' | 'rehearsal'
>;

/**
 * `old`: it was right once. `unknown`: nothing tells, someone has to look. `later`: its turn comes
 * with the first guest, so it is not open.
 */
export type ReadyState = 'ok' | 'missing' | 'old' | 'unknown' | 'later';

export interface ReadyItem {
  id: ReadyId;
  state: ReadyState;
  /** The day it was confirmed, or the time of the last read. */
  at?: string;
  /**
   * More about it: `changed` the design since the file, `inCluster` the backup server, `failed`
   * the last backup, `byHand` in no job but with a backup, `notTold` how it ended, `veeam` or `other`: its jobs are not read, `none` no backup at all,
   * `here` StrataProx backs itself up only onto its own disk, `accepted` that risk, `looked` somebody did in the other product, `noGuests` yet.
   */
  why?:
    | 'changed'
    | 'inCluster'
    | 'failed'
    | 'veeam'
    | 'other'
    | 'none'
    | 'accepted'
    | 'looked'
    | 'noGuests'
    | 'unusable'
    | 'copyFailed'
    | 'notTold'
    | 'sameBuilding'
    | 'byHand'
    | 'here';
  /** Guests without a backup, or servers whose last backup failed. */
  names?: string[];
}

const DAY = 86_400_000;
/** With a self-hosted StrataProx every night is read; without, someone reads now and then. */
const READ_DAYS = { service: 2, file: 30 };
/** A rescue file older than this may miss guests and disks. */
const FILE_DAYS = 30;
const YEAR = 366;
/** What somebody saw in another backup product counts for a quarter. */
const LOOKED_DAYS = 92;

const older = (at: string, days: number, now: number) => now - Date.parse(at) > days * DAY;

function readsItem(project: ProjectData, now: number, service: boolean): ReadyItem {
  const at = Object.values(currentReads(project.servers))
    .map((f) => f.collectedAt)
    .sort()
    .at(-1);
  if (!at) return { id: 'reads', state: 'missing' };
  // One read by hand goes out of date; only following a server keeps it new.
  if (service && !project.follows) return { id: 'reads', state: 'missing', at };
  const old = older(at, service ? READ_DAYS.service : READ_DAYS.file, now);
  return { id: 'reads', state: old ? 'old' : 'ok', at };
}

/** Somebody answers for having no backup, or none elsewhere: then it is decided, and not open. */
function accepted(project: ProjectData, id: ReadyId, rule: string): ReadyItem | null {
  const at = project.riskAcceptances[rule]?.acceptedAt;
  if (!at) return null;
  // What is behind it can have changed since: then the design check asks again, and so does this.
  const f = checkOfRunning(project).findings.find((x) => x.ruleId === rule); // prettier-ignore
  return f?.status === 'accepted' ? { id, state: 'ok', why: 'accepted', at } : null;
}

const nameOf = (g: LiveGuest) => (g.name ? `${g.id} ${g.name}` : String(g.id));

function guestsItem(project: ProjectData, now: number): ReadyItem {
  const { config } = runningState(project);
  const id = 'guests';
  if (!derive(config).hasBackup)
    return accepted(project, id, 'backup.none') ?? { id, state: 'missing', why: 'none' };
  if (noGuestsYet(project.servers)) return { id, state: 'later', why: 'noGuests' };
  if (!derive(config).usesPbs && derive(config).ownJobs) {
    const at = project.ready?.guests;
    if (at && !older(at, LOOKED_DAYS, now)) return { id, state: 'ok', why: 'looked', at };
    return { id, state: 'unknown', why: derive(config).usesOther ? 'other' : 'veeam' };
  }
  const reads = Object.values(currentReads(project.servers)).sort((a, b) =>
    b.collectedAt.localeCompare(a.collectedAt),
  );
  const list = guestCover(config, project.servers, now, project);
  if (!list) return { id, state: 'unknown' };
  // In no job, but with a backup somebody made by hand: that one brings it back.
  // In a job, but never saved yet: a loss does not wait for its first night.
  const without = list.filter((c) => wouldBeLost(c) && (c.job === false || c.worth === 'none'));
  if (without.length > 0)
    return { id, state: 'missing', names: without.map((c) => nameOf(c.guest)) };
  // On a server the last job can be of one guest only; a failed one is worth a look all the same.
  const failed = reads
    .filter((f) => {
      const night = nightRun(f, list);
      return night?.run.result === 'failed' && !night.caughtUp;
    })
    .map((f) => f.host);
  if (failed.length > 0) return { id, state: 'missing', why: 'failed', names: failed.sort() };
  // In a job is not enough: there has to be one, not too old and not damaged.
  const useless = list.filter(wouldBeLost);
  if (useless.length > 0)
    return { id, state: 'missing', why: 'unusable', names: useless.map((c) => nameOf(c.guest)) };
  const byHand = list.filter((c) => c.job === false);
  if (byHand.length > 0)
    return { id, state: 'old', why: 'byHand', names: byHand.map((c) => nameOf(c.guest)) };
  if (list.some((c) => c.job === null)) return { id, state: 'unknown' };
  // Nothing says how the backups are: neither their storages nor the last runs were read.
  const ran = (host: string) => (reads.find((f) => f.host === host)?.backups?.length ?? 0) > 0;
  const proven = list.every((c) => c.worth !== 'unknown' || ran(c.guest.node));
  return proven ? { id, state: 'ok' } : { id, state: 'unknown', why: 'notTold' };
}

function offsiteItem(project: ProjectData, now: number): ReadyItem {
  const { config } = runningState(project);
  const { backup, meta } = config;
  const id = 'offsite';
  if (!derive(config).hasBackup)
    return accepted(project, id, 'backup.none') ?? { id, state: 'missing', why: 'none' };
  // What the backup server says counts more than what the design says.
  const copy = offsiteCopy(project.backupServer, now / 1000);
  if (copy === 'ok')
    return config.rooms.offsite === 'building' && backup.offsiteCopy
      ? { id, state: 'missing', why: 'sameBuilding' }
      : { id, state: 'ok' };
  if (copy !== 'none') return { id, state: 'missing', why: 'copyFailed' };
  // In the same building it burns with the rest.
  if (backup.offsiteCopy && config.rooms.offsite === 'building')
    return { id, state: 'missing', why: 'sameBuilding' };
  if (backupsAway(config)) return { id, state: 'ok' };
  // An import cannot tell; until someone answers, the design only says what it starts with.
  if (meta.running && meta.unread?.includes('backup.no-offsite')) return { id, state: 'unknown' };
  const taken = accepted(project, id, 'backup.no-offsite');
  if (taken) return taken;
  const inCluster = derive(config).usesPbs && backup.pbsPlacement === 'vm';
  return { id, state: 'missing', ...(inCluster && { why: 'inCluster' as const }) };
}

function dated(id: ReadyDate, at: string | undefined, days: number, now: number): ReadyItem {
  if (!at) return { id, state: 'missing' };
  return { id, state: older(at, days, now) ? 'old' : 'ok', at };
}

function fileItem(project: ProjectData, now: number): ReadyItem {
  const at = project.ready?.file;
  const item = dated('file', at, FILE_DAYS, now);
  const changed = at !== undefined && Date.parse(project.config.meta.updatedAt) > Date.parse(at);
  return item.state === 'ok' && changed ? { ...item, state: 'old', why: 'changed' } : item;
}

const selfItem = (self: BackupStanding): ReadyItem =>
  self === 'here' ? { id: 'self', state: 'missing', why: 'here' } : { id: 'self', state: self };

/** What somebody still has to do something about. */
export const openReady = (items: readonly ReadyItem[]): ReadyItem[] =>
  items.filter((i) => i.state !== 'ok' && i.state !== 'later');
/** How many are open, of those whose turn it is. */
export const countReady = (items: readonly ReadyItem[]): { open: number; total: number } => ({
  open: openReady(items).length,
  total: items.filter((i) => i.state !== 'later').length,
});
/** Nobody can bring the guests back, and somebody has said that this is all right. */
export const withoutBackups = (items: readonly ReadyItem[]): boolean =>
  items.some((i) => i.id === 'guests' && i.why === 'accepted');

/** What is handed over with the installation: it exists on paper or on another computer. */
const TO_HAND_OVER = new Set<ReadyId>(['key', 'self', 'notes', 'sheet', 'file']);
export const toHandOver = (items: readonly ReadyItem[]): ReadyItem[] =>
  items
    .filter((i) => TO_HAND_OVER.has(i.id))
    // Every edit makes the file old again: it comes last.
    .toSorted((a, b) => Number(a.id === 'file') - Number(b.id === 'file'));

/** A rehearsal brings guests back from their backups: without either there is none. */
function rehearsalItem(project: ProjectData, now: number): ReadyItem[] {
  const { config } = runningState(project);
  const at = project.ready?.rehearsal;
  if (!at && !derive(config).hasBackup && accepted(project, 'rehearsal', 'backup.none')) return [];
  if (!at && noGuestsYet(project.servers))
    return [{ id: 'rehearsal', state: 'later', why: 'noGuests' }];
  return [dated('rehearsal', at, YEAR, now)];
}

/** Everything that has to be there after a loss, in the order it would be needed. */
export function readiness(
  project: ProjectData,
  {
    now,
    service,
    self = null,
  }: {
    now: number;
    service: boolean;
    /** How StrataProx itself is backed up; null = there is no telling, or it is not theirs to do. */
    self?: BackupStanding | null;
  },
): ReadyItem[] {
  const { config } = runningState(project);
  const ready = project.ready ?? {};
  return [
    readsItem(project, now, service),
    guestsItem(project, now),
    offsiteItem(project, now),
    ...(derive(config).usesPbs && config.backup.encrypt
      ? [dated('key', ready.key, Infinity, now)]
      : []),
    ...(self ? [selfItem(self)] : []),
    fileItem(project, now),
    dated('notes', ready.notes, YEAR, now),
    dated('sheet', ready.sheet, YEAR, now),
    ...rehearsalItem(project, now),
  ];
}
