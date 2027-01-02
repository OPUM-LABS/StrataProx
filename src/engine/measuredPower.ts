// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import type { ServerFacts } from '../model/serverFacts.ts';

/**
 * What the servers say about the power they draw. One read tells only that moment, so the highest
 * value is kept from read to read: over some weeks it is what a server needs under its real load.
 * Pure.
 */

const sameMachine = (a: ServerFacts, b: ServerFacts) =>
  a.hardware.serial || b.hardware.serial
    ? a.hardware.serial === b.hardware.serial
    : a.host === b.host;

/**
 * A new read of a server, with what only the reads before it could tell: the highest power, and what
 * the installer ISO saw of its RAID controller.
 */
export function keepKnown(before: ServerFacts | undefined, now: ServerFacts): ServerFacts {
  const power = keepPower(before, now);
  // What no read tells anew goes along, as long as it is the same machine.
  const next = before && (before.ours || before.outages) && sameMachine(before, now) ? { ...power, ...(before.ours && { ours: before.ours }), ...(before.outages && { outages: before.outages }) } : power; // prettier-ignore
  // Nothing about cards in it: that is no news about the controller.
  const silent = !now.raid && !now.devices;
  const told = before && (before.raid ?? (before.devices ? [] : undefined));
  return silent && told && sameMachine(before, now) ? { ...next, raid: told } : next;
}

/** A new read of a server with the highest value of the reads before it. */
function keepPower(before: ServerFacts | undefined, now: ServerFacts): ServerFacts {
  const old = before?.power;
  if (!before || !old || old.high === null || !sameMachine(before, now)) return now;
  return {
    ...now,
    power: {
      now: now.power?.now ?? null,
      high: Math.max(old.high, now.power?.high ?? 0),
      since: old.since,
      ...(now.power?.toolMissing ? { toolMissing: true } : {}),
    },
  };
}

export interface MeasuredPower {
  /** The highest value of any server; null when none tells. */
  high: { watts: number; host: string; since: string } | null;
  /** Servers whose controller would tell, if `ipmitool` was there. */
  toolMissing: string[];
  /** Servers that were asked and do not tell. */
  silent: string[];
}

/** Null when no read asked for it. */
export function measuredPower(
  servers: Record<string, ServerFacts>,
  nodeCount: number,
): MeasuredPower | null {
  const asked = Object.entries(servers).flatMap(([node, f]) =>
    Number(node) <= nodeCount && f.power ? [{ host: f.host, ...f.power }] : [],
  );
  if (asked.length === 0) return null;
  const told = asked.flatMap(({ high, host, since }) =>
    high === null ? [] : [{ watts: high, host, since }],
  );
  const without = asked.filter((a) => a.high === null);
  return {
    high: told.length > 0 ? told.reduce((a, b) => (b.watts > a.watts ? b : a)) : null,
    toolMissing: without.filter((a) => a.toolMissing).map((a) => a.host),
    silent: without.filter((a) => !a.toolMissing).map((a) => a.host),
  };
}

/** Watts to plan a server with: what was measured, up to the next ten. */
export const wattsToPlan = (high: number): number => Math.ceil(high / 10) * 10;
