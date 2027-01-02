// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import type { ProjectConfig } from '../model/schema.ts';
import { currentReads, type LiveGuest, type ServerFacts } from '../model/serverFacts.ts';
import type { HelpId } from './lineHelp.ts';
import { byImportance, consequenceOf } from './rules/consequence.ts';
import type { Evaluation, Finding } from './rulesEngine.ts';

/**
 * Everything is slow: what StrataProx knows about it beforehand. It measures nothing at that
 * moment, but the weak points of a cluster are the same at night. Pure.
 */

/** Findings with a worse consequence of their own that also make everything slow. */
const SLOW_TOO = new Set([
  ...['ceph.dedicated-network', 'ceph.capacity', 'storage.capacity', 'compute.ram-fit'],
  ...['live.ram', 'live.swap', 'live.swap-zfs', 'live.ssd-wear'],
]);
/** Slow, but nothing the guests notice. */
const ELSEWHERE = new Set(['backup.slow-line']);

/** Where this cluster can become slow, the likeliest first. An accepted risk is still a cause. */
export const weakPoints = ({ findings }: Pick<Evaluation, 'findings'>): Finding[] =>
  findings
    .filter(
      ({ ruleId }) =>
        !ELSEWHERE.has(ruleId) && (SLOW_TOO.has(ruleId) || consequenceOf(ruleId) === 'slow'),
    )
    .sort(byImportance);

/** Lines of the last read that explain slowness. */
export const SLOW_LINES: ReadonlySet<HelpId> = new Set<HelpId>([
  ...(['ceph', 'osdSlow', 'osdsDown', 'cephFullNow', 'cephFull', 'cephTight'] as const),
  ...([
    'storageFullNow',
    'storageFull',
    'poolFull',
    'zfs',
    'offline',
    'offlineOut',
    'linksDown',
  ] as const),
]);

/** When the backups of Proxmox VE begin; empty = there are none, or another program makes them. */
export function backupTimes({ backup }: Pick<ProjectConfig, 'backup'>): string[] {
  if (backup.jobs?.length) return [...new Set(backup.jobs.map((j) => j.schedule))].sort();
  return backup.solution.includes('pbs') ? [backup.schedule] : [];
}

export interface Busy {
  guest: LiveGuest;
  /** Cores it needed in its busy times. */
  cores: number;
}

/** The guests that needed the most CPU in the last month, as Proxmox VE recorded it. */
export function busiest(
  servers: Record<string, ServerFacts>,
  guests: readonly LiveGuest[],
  most = 3,
): Busy[] {
  const used = new Map<number, number>();
  for (const u of Object.values(currentReads(servers)).flatMap((f) => f.guestUsage ?? []))
    used.set(u.id, Math.max(used.get(u.id) ?? 0, u.cpuHigh));
  return (
    guests
      .map((guest) => ({ guest, cores: used.get(guest.id) ?? 0 }))
      // Less than one core slows nobody down.
      .filter((b) => b.cores >= 1)
      .sort((a, b) => b.cores - a.cores)
      .slice(0, most)
  );
}
