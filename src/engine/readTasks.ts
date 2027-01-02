// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import type { Locale } from '../i18n/types.ts';
import { hasCeph } from '../model/extraStorage.ts';
import type { ProjectConfig } from '../model/schema.ts';
import { currentReads, type ServerFacts } from '../model/serverFacts.ts';
import { cephCapacity } from './cephCapacity.ts';
import type { BackupServerFacts } from '../model/backupFacts.ts';
import { backupServerLines } from './backupState.ts';
import { allPass, backupLines } from './changeChecks.ts';
import { computeSizing, RAM_TIGHT } from './computeSizing.ts';
import { diskState } from './measuredWear.ts';
import { allUpToDate } from './updateRound.ts';
import { allNodes } from './networkRenderer.ts';

/**
 * Which tasks of the Operation page a read of the servers completes by itself. A task counts
 * only when the read shows everything it asks for, on every server; what it does not tell stays
 * for a person. Pure.
 */

/** Older reads tell nothing about today. */
const FRESH_MS = 24 * 3_600_000;
/** Backups are looked at every week, so every job of a week has to be well. */
const WEEK_MS = 7 * 86_400_000;
/** The collector reads so many jobs; with more in a week, some were not seen. */
const JOBS_READ = 100;

export const PROVABLE = [
  'operate.updates',
  'operate.backup-check',
  'operate.pbs-check',
  'operate.ceph-health',
  'operate.disk-health',
  'operate.capacity',
  'operate.firewall-on',
] as const;
export type Provable = (typeof PROVABLE)[number];
export const isProvable = (id: string): id is Provable =>
  (PROVABLE as readonly string[]).includes(id);

function backupsWell(config: ProjectConfig, all: ServerFacts[], now: number, locale: Locale) {
  if (!allPass(backupLines(config, byHost(all), now, locale))) return false;
  const guests = all.find((f) => f.guests.list !== null)?.guests.list ?? [];
  return all.every((f) => {
    const mine = guests.filter((g) => g.node === f.host);
    const week = (f.backups ?? []).filter((b) => now - b.end * 1000 <= WEEK_MS);
    if (mine.length === 0) return week.every((b) => b.result === 'ok');
    return (
      week.length < JOBS_READ &&
      week.length > 0 &&
      week.every((b) => b.result === 'ok') &&
      // A job of one guest says nothing about the others.
      (week.some((b) => b.guest === null) || mine.every((g) => week.some((b) => b.guest === g.id)))
    );
  });
}

const byHost = (all: ServerFacts[]) => Object.fromEntries(all.map((f) => [f.host, f]));

const osdsWell = (all: ServerFacts[]) => {
  const osds = all.find((f) => f.cephCluster)?.cephCluster?.osds ?? [];
  return osds.length > 0 && osds.every((o) => o.up && o.in);
};

function cephWell(config: ProjectConfig, all: ServerFacts[]) {
  const used = all.find((f) => f.cephCluster?.usedRatio !== undefined)?.cephCluster?.usedRatio;
  const { safeRatio } = cephCapacity(config);
  return (
    all.every((f) => f.live.cephHealth === 'HEALTH_OK') &&
    osdsWell(all) &&
    used !== undefined &&
    safeRatio > 0 &&
    used <= safeRatio
  );
}

/** A hard disk that sleeps is not asked, and a RAID controller hides its disks. */
const disksWell = (config: ProjectConfig, all: ServerFacts[]) =>
  all.every(
    (f) =>
      f.disks.length > 0 &&
      f.disks.every(
        (d) =>
          !d.asleep &&
          d.wear?.healthy === true &&
          !d.wear.errors &&
          !d.wear.pending &&
          ['ok', 'watch', 'unknown'].includes(diskState(d)),
      ) &&
      (f.zfs
        ? f.zfs.every((p) => p.well)
        : f.bootDisk !== 'zfs-mirror' && !f.storages.some((s) => s.type === 'zfspool')),
  ) &&
  (!hasCeph(config) || osdsWell(all));

function roomLeft(config: ProjectConfig, all: ServerFacts[]) {
  const guests = all.find((f) => f.guests.list !== null)?.guests.list;
  const room = computeSizing(config).guestRamAfterFailureGb;
  if (!guests || room === null || room <= 0) return false;
  const used = guests.filter((g) => g.running).reduce((sum, g) => sum + g.memoryGb, 0);
  return used <= room * RAM_TIGHT;
}

/** The tasks that a read of the cluster `config` describes shows as done. */
export function provenTasks(
  config: ProjectConfig,
  servers: Record<string, ServerFacts>,
  now: number,
  locale: Locale = 'en',
  backupServer?: BackupServerFacts,
): Provable[] {
  const reads = currentReads(servers);
  const all = allNodes(config).map((n) => reads[String(n.index)]);
  const told = all.filter((f) => f !== undefined);
  if (told.length < all.length) return [];
  if (told.some((f) => !(now - Date.parse(f.collectedAt) <= FRESH_MS))) return [];
  const proves: Record<Provable, () => boolean> = {
    'operate.updates': () => allUpToDate(config, reads, now),
    'operate.backup-check': () => backupsWell(config, told, now, locale),
    'operate.pbs-check': () =>
      backupServer !== undefined &&
      now - Date.parse(backupServer.collectedAt) <= FRESH_MS &&
      backupServer.datastores.length > 0 &&
      allPass(backupServerLines(backupServer, now, locale)),
    'operate.ceph-health': () => hasCeph(config) && cephWell(config, told),
    'operate.disk-health': () => disksWell(config, told),
    'operate.capacity': () => roomLeft(config, told),
    'operate.firewall-on': () => told.every((f) => f.firewall?.on && f.firewall.running),
  };
  return PROVABLE.filter((id) => proves[id]());
}
