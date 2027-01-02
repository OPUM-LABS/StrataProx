// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { isRecent } from './guestSizing.ts';
import type { LiveGuest, MemoryPeaks, ServerFacts, SwapFacts } from '../model/serverFacts.ts';

/**
 * The swap of the running servers (asked 2026-12-23). A container has none of its own: its limit
 * says how much of the server's swap it may use. Pure.
 */

/** From this share on it is nearly full. */
const FULL = 0.8;
/** With less free RAM than this share, a full swap ends in killed processes. */
const RAM_SHORT = 0.1;
/** It filled up when it grew by this share within a day. */
const GREW = 0.25;
/** Below this share nobody comes near the limits, whatever they add up to. */
const IN_USE = 0.25;
/** What Proxmox VE recommends for servers. */
export const GOOD_SWAPPINESS = 10;

type SwapGuest = SwapFacts['guests'][number];
export interface ServerSwap {
  host: string;
  swap: SwapFacts;
  full: boolean;
  /** Little RAM is left too, now or when the swap was fullest. */
  short: boolean;
  /** It is not full now, but was in the last day or, if not, in the last 30. */
  peak: { usedGb: number; totalGb: number; at: string; span: 'day' | 'month' } | null;
  /** It filled up within the last day, however much of it is in use now. */
  filled: boolean;
  /** The guests that use most of it, the largest first. */
  top: SwapGuest[];
  /** All that the running containers may use together; null = one has no limit. */
  limitGb: number | null;
  over: boolean;
}

const round = (n: number) => Math.round(n * 10) / 10;

export function serverSwap(facts: ServerFacts): ServerSwap | null {
  const { swap } = facts;
  if (!swap) return null;
  const { totalGb, usedGb } = swap;
  const containers = swap.guests.filter((g) => g.type === 'container');
  const limitGb = containers.some((g) => g.limitGb === null)
    ? null
    : round(containers.reduce((sum, g) => sum + g.limitGb!, 0));
  const isFull = (used: number, total: number) => total > 0 && used >= total * FULL;
  const full = isFull(usedGb, totalGb);
  const wasFull = (span: 'day' | 'month') => {
    const s: NonNullable<MemoryPeaks['day']>['swap'] = facts.memoryPeaks?.[span]?.swap;
    return s && isFull(s.usedGb, s.totalGb) ? { ...s, span } : null;
  };
  const today = wasFull('day');
  const peak = full ? null : (today ?? wasFull('month'));
  const total = facts.memGib ?? 0;
  return {
    host: facts.host,
    swap,
    full,
    short: (full && swap.availableGb < total * RAM_SHORT) || (!!today && today.freeGb < total * RAM_SHORT), // prettier-ignore
    peak: peak && { usedGb: peak.usedGb, totalGb: peak.totalGb, at: peak.at, span: peak.span },
    filled: !!today && today.usedGb - today.lowGb >= today.totalGb * GREW,
    top: swap.guests
      .filter((g) => g.usedGb >= 0.1)
      .sort((a, b) => b.usedGb - a.usedGb)
      .slice(0, 3),
    limitGb,
    over: totalGb > 0 && usedGb >= totalGb * IN_USE && (limitGb === null || limitGb > totalGb),
  };
}

type Kill = NonNullable<SwapFacts['kills']>[number];
export interface GuestKills {
  count: number;
  /** The last one in the log; null = the log does not tell, or no longer. */
  last: Kill | null;
  /** The log was read. */
  logged: boolean;
  /** In the last days, or nobody knows when. */
  recent: boolean;
}

/** What Linux killed in a guest since it started; null = nothing, or not told. */
export function guestKills(
  live: LiveGuest,
  servers: readonly ServerFacts[],
  readAt: string,
): GuestKills | null {
  const count = guestSwap(live, servers)?.killed ?? 0;
  if (count === 0) return null;
  const log = servers.find((f) => f.host === live.node && f.swap)?.swap!.kills;
  const last = log?.findLast((k) => k.id === live.id && k.type === live.type) ?? null;
  // A log that no longer knows of it: it was long ago.
  return { count, last, logged: !!log, recent: last ? isRecent(last.at, readAt) : !log };
}

/** What a guest uses of its server's swap, and what was killed in it; undefined = not told. */
export const guestSwap = (
  live: LiveGuest,
  servers: readonly ServerFacts[],
): SwapGuest | undefined =>
  live.running
    ? servers
        .find((f) => f.host === live.node && f.swap)
        ?.swap!.guests.find((g) => g.id === live.id && g.type === live.type)
    : undefined;
