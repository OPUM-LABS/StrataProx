import { MESSAGES } from '../i18n/messages.ts';
import type { Locale } from '../i18n/types.ts';
import type { BackupServerFacts, StoredBackups } from '../model/backupFacts.ts';
import type { LiveGuest, ServerFacts } from '../model/serverFacts.ts';
import { inDays, WARN_DAYS } from './forecast.ts';
import type { CheckLine } from './verifyServers.ts';

/**
 * Whether the backups are of any use: how old the newest one of each guest is and whether its
 * check ended well, and what the backup server says of its room and its jobs. Pure.
 */

const DAY = 86_400;
/** Jobs run daily or weekly: with a day to spare, an older backup means that one is missing. */
const OLD_DAYS = 8;
/** Where the job runs every day. */
const LATE_DAYS = 2;
const isDaily = (schedule: string) => /^(daily|(\*-\*-\* )?\d{1,2}:\d{2}(:\d{2})?)$/.test(schedule.trim()); // prettier-ignore
/** Proxmox checks backups again after 30 days unless somebody changed that. */
const CHECKED_DAYS = 40;
/** From here on a datastore has to be looked at; garbage collection needs room itself. */
const FULL = 0.85;
const JOB_HELP = { sync: 'jobSync', verify: 'jobVerify', prune: 'jobPrune', gc: 'jobGc' } as const;
/** Names in a line. */
const NAMED = 8;

/** Every storage once: all servers of a cluster see the shared ones. */
export function storedBackups(reads: readonly ServerFacts[]): StoredBackups[] | null {
  const told = reads.filter((f) => f.stored);
  if (told.length === 0) return null;
  const by = new Map<string, StoredBackups>();
  for (const f of told)
    for (const s of f.stored!) {
      const before = by.get(s.storage);
      if (!before) by.set(s.storage, { ...s, guests: [...s.guests] });
      else
        // A local storage of the same name holds other backups on each server.
        for (const g of s.guests) {
          const i = before.guests.findIndex((x) => x.id === g.id);
          if (i < 0) before.guests.push(g);
          else if (g.newest > before.guests[i]!.newest) before.guests[i] = g;
        }
    }
  return [...by.values()];
}

export interface GuestBackup {
  storage: string;
  type: string;
  count: number;
  /** Missing = not told. */
  bytes?: number | undefined;
  newest: number;
  verified: boolean | null;
  lastGood: number | null;
  damaged: number;
}

/** The newest backup of a guest wherever it is; null = there is none. */
export function newestBackup(stored: readonly StoredBackups[], id: number): GuestBackup | null {
  return (
    stored
      .flatMap((s) =>
        s.guests
          .filter((g) => g.id === id)
          .map((g) => ({ storage: s.storage, type: s.type, ...g })),
      )
      .sort((a, b) => b.newest - a.newest)[0] ?? null
  );
}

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
): CheckLine[] {
  const t = MESSAGES[locale].engine.backupState;
  const stored = storedBackups(reads);
  if (!stored || stored.length === 0) return [];
  const lines: CheckLine[] = [];
  // Also of a guest in no job: it may be the only copy there is.
  const damaged = guests.filter((g) => newestBackup(stored, g.id)?.verified === false).map(nameOf);
  if (damaged.length > 0)
    lines.push({
      state: 'fail',
      help: 'storedDamaged',
      key: 'stored:damaged',
      text: t.damaged(list(damaged)),
    });
  const covered = guests.filter((g) => g.check?.backup);
  // Nobody told whether a job has them, and there is none: that is worth a word as well.
  const nowhere = guests
    .filter((g) => typeof g.check?.backup !== 'boolean' && !newestBackup(stored, g.id))
    .map(nameOf);
  if (nowhere.length > 0)
    lines.push({
      ...{ state: 'fail', help: 'storedNowhere', key: 'stored:nowhere' },
      text: t.nowhere(list(nowhere)),
    });
  if (covered.length === 0) return lines;
  const seconds = now / 1000;
  const of = covered.map((g) => ({ g, b: newestBackup(stored, g.id) }));
  const none = of.filter((x) => !x.b).map((x) => nameOf(x.g));
  const old = of
    .filter((x) => x.b && seconds - x.b.newest > OLD_DAYS * DAY)
    .map((x) => t.withDays(nameOf(x.g), Math.floor((seconds - x.b!.newest) / DAY)));
  if (none.length > 0)
    lines.push({ state: 'fail', help: 'storedNone', key: 'stored:none', text: t.none(list(none)) });
  if (old.length > 0)
    lines.push({ state: 'fail', help: 'storedOld', key: 'stored:old', text: t.old(list(old)) });
  // One missed night is seen the day after, not a week later.
  const late = isDaily(schedule)
    ? of
        .filter(
          (x) =>
            x.b && seconds - x.b.newest > LATE_DAYS * DAY && seconds - x.b.newest <= OLD_DAYS * DAY,
        ) // prettier-ignore
        .map((x) => t.withDays(nameOf(x.g), Math.floor((seconds - x.b!.newest) / DAY)))
    : [];
  if (late.length > 0)
    lines.push({ state: 'fail', help: 'storedLate', key: 'stored:late', text: t.late(list(late)) });
  if (none.length + old.length + late.length === 0)
    lines.push({
      state: 'pass',
      text: t.fresh(
        covered.length,
        isDaily(schedule) ? LATE_DAYS : OLD_DAYS,
        guests.length - covered.length,
      ),
    });
  // Only a Proxmox Backup Server checks what it holds.
  const checkable = of.filter((x) => x.b?.type === 'pbs');
  if (checkable.length > 0 && damaged.length === 0) {
    const unchecked = checkable
      .filter((x) => !x.b!.lastGood || seconds - x.b!.lastGood > CHECKED_DAYS * DAY)
      .map((x) => nameOf(x.g));
    lines.push(
      unchecked.length > 0
        ? { state: 'unknown', text: t.unchecked(list(unchecked)) }
        : { state: 'pass', text: t.checked(checkable.length) },
    );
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
        used >= FULL
          ? { state: 'fail', help: 'storeFull', key: `full:${d.name}`, text: t.storeFull(b.host, d.name, num(String(percent))) } // prettier-ignore
          : { state: 'pass', text: t.storeRoom(b.host, d.name, num(String(percent))) },
      );
    // The date is the server's own, from the last month; one in the past means that it stays.
    const left = d.fullAt === undefined ? null : Math.floor((d.fullAt - seconds) / DAY);
    if (!d.failed && used < FULL && left !== null && left > 0 && left <= WARN_DAYS)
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
