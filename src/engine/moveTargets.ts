// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import type { Move, ProjectConfig } from '../model/schema.ts';
import type { ServerFacts } from '../model/serverFacts.ts';
import { readGuests } from './guestLoad.ts';
import { freeRam } from './restoreTest.ts';

/**
 * On which server each VM of the list is made, one after the other in the order of the evenings: each
 * takes its memory with it. With the same answer for all of them they would end up on one server
 * (round 31). Without a read, or with one server, nobody is told anything. Pure.
 */
export function moveTargets(
  config: ProjectConfig,
  servers: Record<string, ServerFacts>,
  moves: readonly Move[],
): Map<string, { host: string; freeGb: number }> {
  const out = new Map<string, { host: string; freeGb: number }>();
  const free = freeRam(config, servers).flatMap((x) => (x.free === null ? [] : [{ host: x.host, gb: x.free }])); // prettier-ignore
  if (free.length < 2) return out;
  const seen = new Set((readGuests(config, servers)?.guests ?? []).map((g) => g.id));
  const open = moves.filter((m) => !(m.vmid && seen.has(m.vmid)));
  for (const m of open.toSorted((a, b) => (a.evening || 999) - (b.evening || 999))) {
    const best = free.toSorted((a, b) => b.gb - a.gb)[0]!;
    if (best.gb > 0) out.set(m.id, { host: best.host, freeGb: Math.floor(best.gb) });
    best.gb -= m.memoryGb;
  }
  return out;
}
