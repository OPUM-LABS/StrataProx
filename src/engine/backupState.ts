// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { offNow } from './serverState.ts';
import { TEXT_DATES } from '../i18n/dates.ts';
import { MESSAGES } from '../i18n/messages.ts';
import type { Locale } from '../i18n/types.ts';
import type { BackupServerFacts } from '../model/backupFacts.ts';
import type { LiveGuest, ServerFacts } from '../model/serverFacts.ts';
import { inDays, WARN_DAYS } from './forecast.ts';
import { coverOf, isDaily, LATE_DAYS, OLD_DAYS, type GuestCover } from './guestCover.ts';
import { STORE_FULL } from './storageFill.ts';
import type { CheckLine } from './verifyServers.ts';

/**
 * Whether the backups are of any use: how old the newest one of each guest is and whether its
 * check ended well, and what the backup server says of its room and its jobs. Pure.
 */

const DAY = 86_400;
/** Proxmox checks backups again after 30 days unless somebody changed that. */
const CHECKED_DAYS = 40;
const JOB_HELP = { sync: 'jobSync', verify: 'jobVerify', prune: 'jobPrune', gc: 'jobGc' } as const;
/** Names in a line. */
const NAMED = 8;

const nameOf = (g: LiveGuest) => (g.name ? `${g.name} (${g.id})` : String(g.id));
const list = (names: string[]) =>
  names.length > NAMED
    ? `${names.slice(0, NAMED).join(', ')} … (${names.length})`
    : names.join(', ');

/** The backups of the guests a job covers, and damaged ones of any guest; nothing when no read tells. */
export function storedLines(
  guests: readonly LiveGuest[],
  reads: readonly ServerFacts[],
  now: number,
  locale: Locale,
  /** When the backup job runs, as a calendar event of systemd. */
  schedule = '',
  /** When a guest got into its job, by its ID. */
  joined: Readonly<Record<string, string>> = {},
  /** Whether the other servers reach all disks of a guest: then the one that is off has none of them. */
  reached: (id: number) => boolean = () => false,
): CheckLine[] {
  const t = MESSAGES[locale].engine.backupState;
  const all = coverOf(guests, reads, now, schedule);
  // Only when a storage for backups was read is there anything to say.
  if (all.every((c) => c.worth === 'unknown')) return [];
  const lines: CheckLine[] = [];
  // A date, as the number of days would stand still with an old read.
  const day = new Intl.DateTimeFormat(TEXT_DATES[locale], { dateStyle: 'medium' });
  /** Of many, the line on a page says how many, and the names open with it. */
  const brief = (names: string[], text: (n: number) => string) =>
    names.length > 3 ? { brief: { text: text(names.length), names } } : {};
  const named = (list: readonly GuestCover[]) => list.map((c) => nameOf(c.guest));
  const aged = (list: readonly GuestCover[]) =>
    list.map((c) => t.withDay(nameOf(c.guest), day.format((c.newest?.newest ?? 0) * 1000)));
  // Also of a guest in no job: it may be the only copy there is.
  const damaged = named(all.filter((c) => c.worth === 'damaged'));
  if (damaged.length > 0)
    lines.push({
      state: 'fail',
      help: 'storedDamaged',
      key: 'stored:damaged',
      text: t.damaged(list(damaged)),
    });
  // Nobody told whether a job has them, and there is none: that is worth a word as well.
  const nowhere = named(all.filter((c) => c.job === null && c.worth === 'none'));
  if (nowhere.length > 0)
    lines.push({
      ...{ state: 'fail', help: 'storedNowhere', key: 'stored:nowhere' },
      text: t.nowhere(list(nowhere)),
    });
  const covered = all.filter((c) => c.job);
  if (covered.length === 0) return lines;
  /** In the job since, and it has not run on their server after that. */
  const off = offNow(Object.fromEntries(reads.entries()));
  const early = (c: GuestCover) => {
    // No job runs on a server that is off.
    if (off.has(c.guest.node)) return false;
    const at = Date.parse(joined[String(c.guest.id)] ?? '') / 1000;
    const run = reads.find((f) => f.host === c.guest.node)?.backups?.find((b) => b.guest === null);
    return c.worth === 'none' && at > 0 && !(run && run.end > at) && now / 1000 - at < OLD_DAYS * DAY; // prettier-ignore
  };
  const soon = named(covered.filter(early));
  if (soon.length > 0) lines.push({ state: 'pass', text: t.soon(list(soon)), ...brief(soon, t.many.soon) }); // prettier-ignore
  const bare = covered.filter((c) => c.worth === 'none' && !early(c));
  const only = (c: GuestCover) => off.has(c.guest.node) && !reached(c.guest.id);
  const none = named(bare.filter((c) => !only(c)));
  // No job can run there, so nobody is sent to start one.
  const noneOff = named(bare.filter(only));
  if (noneOff.length > 0) lines.push({ state: 'fail', key: 'stored:none-off', text: t.noneOff(list(noneOff)) }); // prettier-ignore
  // A damaged one can be old as well.
  const old = aged(covered.filter((c) => c.days !== null && now / 1000 - c.newest!.newest > OLD_DAYS * DAY)); // prettier-ignore
  // One missed night is seen the day after, not a week later.
  const lateAll = covered.filter((c) => c.worth === 'late');
  // That its last run failed is said already, and that no newer one is there.
  const late = aged(lateAll.filter((c) => !c.missed));
  if (none.length > 0)
    lines.push({
      state: 'fail',
      help: 'storedNone',
      key: 'stored:none',
      text: t.none(list(none)),
      ...brief(none, t.many.none),
    });
  if (old.length > 0)
    lines.push({
      state: 'fail',
      help: 'storedOld',
      key: 'stored:old',
      text: t.old(list(old)),
      ...brief(old, t.many.old),
    });
  if (late.length > 0)
    lines.push({
      state: 'fail',
      help: 'storedLate',
      key: 'stored:late',
      text: t.late(list(late)),
      ...brief(late, t.many.late),
    });
  if (none.length + old.length + lateAll.length + soon.length === 0)
    lines.push({
      state: 'pass',
      text: t.fresh(
        covered.length,
        isDaily(schedule) ? LATE_DAYS : OLD_DAYS,
        guests.length - covered.length,
      ),
    });
  // Only a Proxmox Backup Server checks what it holds.
  const checkable = covered.filter((c) => c.newest?.type === 'pbs');
  if (checkable.length > 0 && damaged.length === 0) {
    /** The job that checks them runs once a day: the very first one of today is still to come. */
    const firstOne = ({ newest: b }: GuestCover) =>
      b!.count === 1 && !b!.lastGood && now / 1000 - b!.newest < 1.5 * DAY;
    const checked = checkable.filter((c) => !firstOne(c)).length;
    const unchecked = checkable
      .filter((c) => !firstOne(c))
      .filter(({ newest: b }) => !b!.lastGood || now / 1000 - b!.lastGood > CHECKED_DAYS * DAY)
      .map((c) => nameOf(c.guest));
    if (unchecked.length > 0) lines.push({ state: 'unknown', text: t.unchecked(list(unchecked)) });
    else if (checked > 0) lines.push({ state: 'pass', text: t.checked(checked, checkable.length) });
    const first = named(checkable.filter(firstOne));
    if (first.length > 0) lines.push({ state: 'pass', text: t.checkComes(list(first)) });
  }
  return lines;
}

/** What the backup server says about itself. */
export function backupServerLines(
  b: BackupServerFacts | undefined,
  now: number,
  locale: Locale,
): CheckLine[] {
  if (!b) return [];
  const t = MESSAGES[locale].engine.backupState;
  const num = MESSAGES[locale].common.num;
  const seconds = now / 1000;
  const lines: CheckLine[] = [];
  for (const d of b.datastores) {
    const used = d.totalBytes > 0 ? d.usedBytes / d.totalBytes : 0;
    const percent = Math.round(used * 100);
    if (d.failed)
      lines.push({
        state: 'fail',
        help: 'storeGone',
        key: `store:${d.name}`,
        text: t.storeGone(b.host, d.name),
      });
    else if (d.totalBytes > 0)
      lines.push(
        used >= STORE_FULL
          ? { state: 'fail', help: 'storeFull', key: `full:${d.name}`, text: t.storeFull(b.host, d.name, num(String(percent))) } // prettier-ignore
          : { state: 'pass', text: t.storeRoom(b.host, d.name, num(String(percent))) },
      );
    // The date is the server's own, from the last month; one in the past means that it stays.
    const left = d.fullAt === undefined ? null : Math.floor((d.fullAt - seconds) / DAY);
    if (!d.failed && used < STORE_FULL && left !== null && left > 0 && left <= WARN_DAYS)
      lines.push({ state: 'fail', help: 'filling', key: `filling:${d.name}`, text: t.storeSoonFull(b.host, d.name, inDays(left, locale)) }); // prettier-ignore
    // Without it, deleted backups go on taking space.
    if (!d.failed && b.jobs.some((j) => j.kind === 'gc' && j.store === d.name && j.schedule === ''))
      lines.push({
        state: 'fail',
        help: 'noGc',
        key: `nogc:${d.name}`,
        text: t.noGc(b.host, d.name),
      });
  }
  const jobs = b.jobs.filter((j) => j.schedule !== '' || j.end !== null);
  for (const j of jobs) {
    const what = t.jobs[j.kind](j.store);
    if (j.ok === false)
      lines.push({
        state: 'fail',
        help: JOB_HELP[j.kind],
        key: `job:${j.kind}:${j.id}`,
        text: t.jobFailed(b.host, what),
      });
    else if (j.end === null) lines.push({ state: 'unknown', text: t.jobNever(b.host, what) });
  }
  if (jobs.length > 0 && jobs.every((j) => j.ok === true))
    lines.push({ state: 'pass', text: t.jobsWell(b.host, jobs.length) });
  if (b.datastores.length > 0 && !jobs.some((j) => j.kind === 'verify'))
    lines.push({ state: 'fail', help: 'noVerify', key: 'noverify', text: t.noVerify(b.host) });
  if (offsiteCopy(b, seconds) === 'ok') lines.push({ state: 'pass', text: t.offsite(b.host) });
  return lines;
}

/**
 * The copy at another place, as the backup server's sync jobs tell. `none` proves nothing: the
 * other server can fetch it by itself, and then only that one knows.
 */
export function offsiteCopy(
  b: BackupServerFacts | undefined,
  seconds: number,
): 'ok' | 'failed' | 'old' | 'none' {
  // One that fetches brings the backups of another server here.
  const jobs = (b?.jobs ?? []).filter((j) => j.kind === 'sync' && j.remote && j.push !== false);
  if (jobs.length === 0) return 'none';
  if (jobs.some((j) => j.ok && j.end !== null && seconds - j.end <= OLD_DAYS * DAY)) return 'ok';
  return jobs.some((j) => j.ok === false) ? 'failed' : 'old';
}
