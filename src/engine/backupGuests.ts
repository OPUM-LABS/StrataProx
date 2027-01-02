// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { storageOfJob } from '../model/backupTargets.ts';
import type { BackupServerFacts } from '../model/backupFacts.ts';
import type { Guest } from '../model/guests.ts';
import type { BackupJob, Move, ProjectConfig } from '../model/schema.ts';
import { sizeGb, stillToCome } from './moves.ts';
import { currentReads, type ServerFacts } from '../model/serverFacts.ts';
import { backupJobsOf } from './backupJobs.ts';
import { ownDatastore } from './backupServerView.ts';
import { guestStorages } from './guestGuide.ts';
import { isGone, readGuests } from './guestLoad.ts';

/**
 * What the backups hold, counted from the guests in them: their disks, and how much of those is
 * really in use as far as the storages tell. A backup leaves out empty space. Pure.
 */

export interface BackupGuests {
  /** In a backup job. */
  count: number;
  /** In none. */
  left: number;
  /** The size of their disks, without those a backup leaves out, in TB. */
  diskTb: number;
  /** Of that in use, in TB; the whole size where nobody tells. */
  dataTb: number;
  /** A storage told how full it is. */
  measured: boolean;
}

/** Storages that hold nothing but disks of guests: how full they are says how full those are. */
const ONLY_DISKS = new Set(['rbd', 'zfspool', 'lvmthin']);
/** Every server says the same about it. */
const SHARED = new Set(['rbd']);

const covers = (j: BackupJob, g: Guest, node: string | undefined): boolean => {
  if (j.node && node && j.node !== node) return false;
  if (j.all) return !j.guests.includes(g.id);
  return j.pool ? g.pool === j.pool : j.guests.includes(g.id);
};

type Project = {
  config: ProjectConfig;
  guests: readonly Guest[];
  servers: Record<string, ServerFacts>;
  /** VMs that are still to move here: once they are, the jobs for all guests take them. */
  moves?: readonly Move[] | undefined;
};

const newestFirst = (servers: Record<string, ServerFacts>) =>
  Object.values(currentReads(servers)).sort((a, b) => b.collectedAt.localeCompare(a.collectedAt));

/**
 * Null = there are no guests to count. Without `only` it is what goes to the backup server, with
 * it what this one job saves.
 */
export function backupGuests(
  { config, guests, servers, moves = [] }: Project,
  only?: BackupJob,
): BackupGuests | null {
  const live = readGuests(config, servers);
  const at = new Map(live?.guests.map((g) => [g.id, g.node]));
  const mine = guests.filter((g) => !g.draft && !isGone(g, live, at.has(g.id)));
  const coming = stillToCome(moves, new Set([...at.keys(), ...guests.map((g) => g.id)]));
  if (mine.length + coming.length === 0) return null;
  const reads = newestFirst(servers);
  const types = new Map(
    reads.flatMap((f) =>
      [...f.storages, ...(f.live.storageStatus ?? [])].map((s) => [s.id, s.type] as const),
    ),
  );
  const all = backupJobsOf(config);
  // Only what goes to the backup server, where the servers tell which storage that is.
  const jobs = only
    ? [only]
    : all.filter((j) => !storageOfJob(config, j) && (types.get(j.storage) ?? 'pbs') === 'pbs');
  const inJob = (g: Guest) =>
    (!only && all.length === 0) || jobs.some((j) => covers(j, g, at.get(g.id)));

  const main = guestStorages(config, false)[0]?.id ?? '';
  const disksOf = (g: Guest) =>
    [{ storage: g.storage, sizeGb: g.diskGb, backup: true }, ...g.disks].map((d) => {
      const storage = d.storage || main;
      const shared = SHARED.has(types.get(storage) ?? '');
      // One that is only planned is on no storage yet: of its disks nothing is “in use” (round 32).
      if (live && !at.has(g.id)) return { ...d, place: '' };
      return { ...d, place: shared ? storage : `${at.get(g.id) ?? ''}/${storage}` };
    });
  const given = new Map<string, number>();
  for (const d of mine.flatMap(disksOf))
    if (d.place) given.set(d.place, (given.get(d.place) ?? 0) + d.sizeGb);
  const used = new Map<string, number>();
  for (const f of reads)
    for (const s of f.live.storageStatus ?? []) {
      if (s.usedBytes === undefined || !ONLY_DISKS.has(s.type)) continue;
      // Copies of the guests of other servers are in there too.
      if (s.type === 'zfspool' && f.replication?.length !== 0) continue;
      const place = SHARED.has(s.type) ? s.id : `${f.host}/${s.id}`;
      if (!used.has(place)) used.set(place, s.usedBytes / 2 ** 30);
    }
  /** The part of the disks there that is in use; null = not told. */
  const fill = (place: string): number | null => {
    const [gb, of] = [used.get(place), given.get(place)];
    return gb === undefined || !of ? null : Math.min(1, gb / of);
  };

  /** Whoever is in no list of a job yet will be in one for all. */
  const taken = jobs.some((j) => j.all && !j.node) || (!only && all.length === 0) ? coming : [];
  const comingGb = taken.reduce((n, m) => n + sizeGb(m), 0);
  const saved = mine.filter(inJob);
  const disks = saved.flatMap(disksOf).filter((d) => d.backup);
  // Proxmox VE counts disks in GiB, the plan in TB.
  const tb = (gb: number) => Math.round((gb * 2 ** 30) / 1e9) / 1000;
  return {
    count: saved.length + taken.length,
    left: mine.length - saved.length + coming.length - taken.length,
    diskTb: tb(disks.reduce((n, d) => n + d.sizeGb, comingGb)),
    dataTb: tb(disks.reduce((n, d) => n + d.sizeGb * (fill(d.place) ?? 1), comingGb)),
    measured: disks.some((d) => d.sizeGb > 0 && fill(d.place) !== null),
  };
}

export interface DatastoreNow {
  usedTb: number;
  totalTb: number;
  /** When a server was read last that tells. */
  at: string;
}

/** How full the datastore is, as the servers see their storage of the backup server. */
export function datastoreNow(
  { config, servers }: Omit<Project, 'guests'>,
  backupServer?: BackupServerFacts,
): DatastoreNow | null {
  const targets = new Set(backupJobsOf(config).map((j) => j.storage));
  const found = newestFirst(servers).flatMap((f) =>
    (f.live.storageStatus ?? []).flatMap((s) =>
      s.type === 'pbs' && s.usedBytes !== undefined && s.totalBytes
        ? [
            {
              id: s.id,
              usedTb: s.usedBytes / 1e12,
              totalTb: s.totalBytes / 1e12,
              at: f.collectedAt,
            },
          ]
        : [],
    ),
  );
  const best = found.find((s) => targets.has(s.id)) ?? found[0];
  const own = backupServer && ownDatastore(config, backupServer);
  if (own?.totalBytes && !own.failed && !(best && best.at > backupServer!.collectedAt))
    return { usedTb: own.usedBytes / 1e12, totalTb: own.totalBytes / 1e12, at: backupServer!.collectedAt }; // prettier-ignore
  return best ? { usedTb: best.usedTb, totalTb: best.totalTb, at: best.at } : null;
}
