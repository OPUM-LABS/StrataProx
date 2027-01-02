// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import type { BackupServerFacts } from '../model/backupFacts.ts';
import type { Guest } from '../model/guests.ts';
import type { ProjectConfig, Retention } from '../model/schema.ts';
import { currentReads, type ServerFacts } from '../model/serverFacts.ts';
import { storedBackups } from './storedBackups.ts';
import { openQuestions, type QuestionId } from './confirm.ts';
import { readGuests } from './guestLoad.ts';
import { unreadRules } from './rules/unread.ts';

/**
 * What the backup server says, for the Backup step: how full it gets, how much deduplication
 * saves, which of its settings the design has differently, and the backups of each guest. Pure.
 */

type Datastore = BackupServerFacts['datastores'][number];
type Job = BackupServerFacts['jobs'][number];

const DAY = 86_400;
/** Beyond ten years a date says nothing. */
const FAR_DAYS = 3650;

/** The datastore of the design; the only one there is, when it is called otherwise. */
export function ownDatastore(config: ProjectConfig, b: BackupServerFacts): Datastore | undefined {
  const name = config.backup.datastore ?? 'store1';
  const named = b.datastores.find((d) => d.name === name);
  return named ?? (b.datastores.length === 1 ? b.datastores[0] : undefined);
}

/** How many times over the backups would need their space without deduplication; null = not told. */
export const dedupOf = (d: Datastore): number | null =>
  d.indexBytes && d.diskBytes ? d.indexBytes / d.diskBytes : null;

/**
 * Days until it is full, as the backup server works it out from the last month; `never` when it
 * does not grow, null when it says nothing yet.
 */
export function daysToFull(d: Datastore, at: string): number | 'never' | null {
  if (d.fullAt === undefined || d.fullAt < 0) return null;
  const days = (d.fullAt - Date.parse(at) / 1000) / DAY;
  return days <= 0 || days > FAR_DAYS ? 'never' : days;
}

/** What it grows by in a day, in bytes; null when it does not, or is not told. */
export function growthOf(d: Datastore, at: string): number | null {
  const days = daysToFull(d, at);
  return typeof days === 'number' && days >= 1 ? (d.totalBytes - d.usedBytes) / days : null;
}

/**
 * How many backups the server keeps of all guests; null when that is not one clear answer: some
 * namespaces have rules of their own, or only every hour is counted, which the design cannot.
 */
function keptBy(store: string, jobs: readonly Job[]): Retention | null {
  const all = jobs.filter((j) => j.kind === 'prune' && j.store === store && j.schedule !== '');
  if (all.length === 0) return { last: 0, daily: 0, weekly: 0, monthly: 0, yearly: 0 };
  const [job] = all;
  if (all.length > 1 || job!.part || !job!.keep) return null;
  const { hourly, ...keep } = job!.keep;
  if (hourly > 0 && Object.values(keep).every((n) => n === 0)) return null;
  const most = (n: number) => Math.min(999, Math.round(n));
  return {
    ...{ last: most(keep.last), daily: most(keep.daily), weekly: most(keep.weekly) },
    ...{ monthly: most(keep.monthly), yearly: most(keep.yearly) },
  };
}

/**
 * Whether the server alone says how long backups stay. Proxmox VE can delete them too, by its jobs
 * or its storage: then the server's longer times would promise backups that are gone.
 */
function serverDecides({ backup, meta }: ProjectConfig, open: ReadonlySet<QuestionId>): boolean {
  const jobs = backup.jobs ?? [];
  if (jobs.some((j) => Object.values(j.retention ?? {}).some((n) => n > 0))) return false;
  // Each of its jobs says that it keeps everything.
  if (jobs.length > 0 && jobs.every((j) => j.retention)) return true;
  return !meta.running || open.has('retention');
}

/** How long Proxmox VE itself keeps backups, where it deletes them as well; null = only the server does. */
export function alsoDeletes(config: ProjectConfig): Retention | null {
  if (!config.meta.running) return null;
  if (serverDecides(config, new Set<QuestionId>(openQuestions(config)))) return null;
  const own = config.backup.jobs?.find((j) => Object.values(j.retention ?? {}).some((n) => n > 0));
  return own?.retention ?? config.backup.retention;
}

/** What the server has set otherwise than the design, or what nobody confirmed there yet. */
export interface ServerSettings {
  datastore?: string;
  /** Usable space in TB. */
  sizeTb?: number;
  retention?: Retention;
  /** A job sends the backups to another server. */
  offsite?: true;
}

const sameKeep = (a: Retention, b: Retention) =>
  (['last', 'daily', 'weekly', 'monthly', 'yearly'] as const).every((k) => a[k] === b[k]);

export function serverSettings(config: ProjectConfig, b: BackupServerFacts): ServerSettings {
  const { backup } = config;
  const d = ownDatastore(config, b);
  if (!d || d.failed) return {};
  const open = new Set<QuestionId>(openQuestions(config));
  const out: ServerSettings = {};
  if (d.name !== (backup.datastore ?? 'store1')) out.datastore = d.name;
  const size = Math.round(d.totalBytes / 1e10) / 100;
  if (size > 0 && Math.abs(size - backup.pbsDiskTb) > size * 0.02) out.sizeTb = size;
  const keep = serverDecides(config, open) ? keptBy(d.name, b.jobs) : null;
  const deletes = keep && Object.values(keep).some((n) => n > 0);
  // That it deletes nothing only counts while nobody said who does.
  if (keep && (open.has('retention') || (deletes && !sameKeep(keep, backup.retention))))
    out.retention = keep;
  const sends = b.jobs.some(
    (j) => j.kind === 'sync' && j.remote && j.push && j.store === d.name && j.schedule !== '',
  );
  if (sends && !backup.offsiteCopy) out.offsite = true;
  return out;
}

/** The design with these settings; what the server told needs no confirmation any more. */
export function withServerSettings(config: ProjectConfig, s: ServerSettings): ProjectConfig {
  const told = [...(s.retention ? ['read.retention'] : []), ...(s.offsite ? ['backup.no-offsite'] : [])]; // prettier-ignore
  return {
    ...config,
    ...(config.meta.running && told.length > 0
      ? {
          meta: {
            ...config.meta,
            unread: unreadRules(config).filter((x) => !told.includes(x)),
          },
        }
      : {}),
    backup: {
      ...config.backup,
      ...(s.datastore ? { datastore: s.datastore } : {}),
      ...(s.sizeTb ? { pbsDiskTb: s.sizeTb } : {}),
      ...(s.retention ? { retention: s.retention } : {}),
      ...(s.offsite ? { offsiteCopy: true } : {}),
    },
  };
}

export interface GuestBackups {
  id: number;
  /** '' = nobody knows it any more. */
  name: string;
  storage: string;
  /** Of a Proxmox Backup Server: its size is the one before deduplication. */
  pbs: boolean;
  count: number;
  /** Seconds. */
  newest: number;
  verified: boolean | null;
  bytes: number | null;
  /** The guest is on no server any more. */
  gone: boolean;
}

/** The backups of each guest in each storage, the biggest first; null = no read tells. */
export function guestBackups(
  config: ProjectConfig,
  guests: readonly Guest[],
  servers: Record<string, ServerFacts>,
): GuestBackups[] | null {
  const stored = storedBackups(Object.values(currentReads(servers)));
  if (!stored) return null;
  const live = readGuests(config, servers);
  const there = new Map(live?.guests.map((g) => [g.id, g.name]));
  const mine = new Map(guests.map((g) => [g.id, g.name]));
  return stored
    .flatMap((s) =>
      s.guests.map((g) => ({
        ...{ id: g.id, name: mine.get(g.id) ?? there.get(g.id) ?? '', storage: s.storage },
        ...{ pbs: s.type === 'pbs', count: g.count, newest: g.newest, verified: g.verified },
        bytes: g.bytes ?? null,
        gone: live?.complete === true && !there.has(g.id),
      })),
    )
    .sort((a, b) => (b.bytes ?? 0) - (a.bytes ?? 0) || b.newest - a.newest || a.id - b.id);
}
