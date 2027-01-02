// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import type { ProjectConfig } from '../model/schema.ts';
import {
  currentReads,
  type GuestUsageFacts,
  type LiveGuest,
  type ServerFacts,
} from '../model/serverFacts.ts';
import { readGuests } from './guestLoad.ts';

/**
 * Guests that got more than they ever use, or less than they need, from what Proxmox VE recorded
 * in the last month. Careful on purpose: a guest that is too small hurts more than one that is too
 * large. Pure.
 */

/** Shorter says nothing: a month end or a backup night is not in it. */
const MIN_DAYS = 14;
/** A peak below this share of what it has is far away from it. */
const RAM_LOW = 0.5;
const CPU_LOW = 0.35;
/** Room above the highest value ever seen. */
const RAM_ROOM = 1.3;
const CPU_ROOM = 1.5;
/** Not worth a restart. */
const MIN_RAM_GB = 2;
const MIN_CORES = 2;
/** For a twentieth of the time it needs more than this of its cores. */
const CPU_HIGH = 0.85;
const RAM_HIGH = 0.95;

/** One full moment weeks ago is no reason for more memory: it has to be recent, or to come back. */
const RECENT_DAYS = 7;
const OFTEN_DAYS = 3;

/** Sizes people choose. */
const RAM_STEPS = [0.5, 1, 1.5, 2, 3, 4, 6, 8, 12, 16, 24, 32, 48, 64, 96, 128, 192, 256, 384, 512];

export interface GuestSizing {
  guest: LiveGuest;
  usage: GuestUsageFacts;
  /** More than it ever used: what it had at most, and what would do. */
  ram?: { peakGb: number; enoughGb: number };
  cpu?: { peak: number; enough: number };
  /** Less than it needs. */
  small?: ('cpu' | 'ram')[];
  /** When its memory was full, with `ram` in `small`. */
  full?: MemoryFull;
}

/** Whether `at` was shortly before the read. */
export const isRecent = (at: string, readAt: string): boolean =>
  Date.parse(readAt) - Date.parse(at) <= RECENT_DAYS * 86_400_000;

export interface MemoryFull {
  /** null = a read of an older collector, which does not tell when. */
  days: number | null;
  at?: string;
  sinceGb?: number;
  /** Recently or again and again: it needs more. */
  needsMore: boolean;
}
/**
 * Whether a container filled its memory in the last month. Of a VM the memory it uses as a cache
 * counts too, so a full one is no sign; of a container Proxmox VE leaves the cache out.
 */
export function memoryFull(
  guest: LiveGuest,
  usage: GuestUsageFacts,
  readAt: string,
): MemoryFull | null {
  if (guest.type !== 'container') return null;
  const full = usage.memFull;
  if (!full)
    return usage.memPeakGb >= guest.memoryGb * RAM_HIGH ? { days: null, needsMore: false } : null;
  if (full.days === 0 || !full.at) return null;
  return {
    ...full,
    needsMore: full.days >= OFTEN_DAYS || isRecent(full.at, readAt),
  };
}

const round1 = (n: number) => Math.round(n * 10) / 10;

export function sizeOf(
  guest: LiveGuest,
  usage: GuestUsageFacts,
  /** When the servers were read. */
  readAt: string,
): GuestSizing | null {
  if (!guest.running || usage.days < MIN_DAYS) return null;
  const out: GuestSizing = { guest, usage };
  if (usage.memPeakGb > 0 && usage.memPeakGb <= guest.memoryGb * RAM_LOW) {
    const wanted = usage.memPeakGb * RAM_ROOM;
    const enoughGb = RAM_STEPS.find((s) => s >= wanted) ?? guest.memoryGb;
    if (guest.memoryGb - enoughGb >= MIN_RAM_GB)
      out.ram = { peakGb: round1(usage.memPeakGb), enoughGb };
  }
  if (usage.cpuPeak <= guest.cores * CPU_LOW) {
    const enough = Math.max(2, Math.ceil(usage.cpuPeak * CPU_ROOM));
    if (guest.cores - enough >= MIN_CORES) out.cpu = { peak: round1(usage.cpuPeak), enough };
  }
  const small: GuestSizing['small'] = [];
  if (guest.cores > 0 && usage.cpuHigh >= guest.cores * CPU_HIGH) small.push('cpu');
  const full = memoryFull(guest, usage, readAt);
  if (full?.needsMore) {
    small.push('ram');
    out.full = full;
  }
  if (small.length > 0) out.small = small;
  return out.ram || out.cpu || out.small ? out : null;
}

export interface SizingReport {
  /** Guests whose load was recorded long enough. */
  told: number;
  large: GuestSizing[];
  small: GuestSizing[];
  freeGb: number;
  freeCores: number;
}

/** All guests that run; null when no read tells how much they use. */
export function guestSizing(
  config: ProjectConfig,
  servers: Record<string, ServerFacts>,
): SizingReport | null {
  const reads = Object.values(currentReads(servers));
  if (!reads.some((f) => f.guestUsage)) return null;
  const usage = new Map(reads.flatMap((f) => (f.guestUsage ?? []).map((u) => [u.id, u] as const)));
  const read = readGuests(config, servers);
  const readAt = read?.readAt ?? '';
  const guests = (read?.guests ?? []).filter((g) => g.running);
  const told = guests.flatMap((g) => {
    const u = usage.get(g.id);
    return u && u.days >= MIN_DAYS ? [{ g, u }] : [];
  });
  const all = told.flatMap(({ g, u }) => sizeOf(g, u, readAt) ?? []);
  const large = all.filter((s) => s.ram || s.cpu);
  const freed = (s: GuestSizing) => (s.ram ? s.guest.memoryGb - s.ram.enoughGb : 0);
  return {
    told: told.length,
    large: large.sort((a, b) => freed(b) - freed(a) || a.guest.id - b.guest.id),
    small: all.filter((s) => s.small).sort((a, b) => a.guest.id - b.guest.id),
    freeGb: round1(large.reduce((n, s) => n + freed(s), 0)),
    freeCores: large.reduce((n, s) => n + (s.cpu ? s.guest.cores - s.cpu.enough : 0), 0),
  };
}
