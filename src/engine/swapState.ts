import type { LiveGuest, ServerFacts, SwapFacts } from '../model/serverFacts.ts';

/**
 * The swap of the running servers (asked 2026-12-23). A container has none of its own: its limit
 * says how much of the server's swap it may use. Pure.
 */

/** From this share on it is nearly full. */
const FULL = 0.8;
/** With less free RAM than this share, a full swap ends in killed processes. */
const RAM_SHORT = 0.1;
/** Below this share nobody comes near the limits, whatever they add up to. */
const IN_USE = 0.25;
/** What Proxmox VE recommends for servers. */
export const GOOD_SWAPPINESS = 10;

type SwapGuest = SwapFacts['guests'][number];
export interface ServerSwap {
  host: string;
  swap: SwapFacts;
  full: boolean;
  /** Little RAM is left too. */
  short: boolean;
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
  return {
    host: facts.host,
    swap,
    full: totalGb > 0 && usedGb >= totalGb * FULL,
    short: swap.availableGb < (facts.memGib ?? 0) * RAM_SHORT,
    top: swap.guests
      .filter((g) => g.usedGb >= 0.1)
      .sort((a, b) => b.usedGb - a.usedGb)
      .slice(0, 3),
    limitGb,
    over: totalGb > 0 && usedGb >= totalGb * IN_USE && (limitGb === null || limitGb > totalGb),
  };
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
