// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import type { LiveGuest, ServerFacts } from '../model/serverFacts.ts';
import { liveGuests } from './guestCompare.ts';

/** The running servers as last read, for the gap check (PLAN.md v1.30). */
export interface LiveCluster {
  readAt: string;
  servers: ServerFacts[];
  guests: LiveGuest[];
  /** Every planned server is covered by the reads. */
  complete: boolean;
  /** Of the newest read that has it. */
  setup: ServerFacts['setup'];
  /** Guests that HA starts. */
  ha: Set<number>;
}

type Servers = Record<string, ServerFacts>;
/** The list of guests asks for every guest, always with the same servers. */
const last = new WeakMap<Servers, { nodeCount: number; live: LiveCluster | null }>();

/** null = no server was read. */
export function liveCluster(servers: Servers, nodeCount: number): LiveCluster | null {
  const known = last.get(servers);
  if (known?.nodeCount === nodeCount) return known.live;
  const live = build(servers, nodeCount);
  last.set(servers, { nodeCount, live });
  return live;
}

function build(servers: Servers, nodeCount: number): LiveCluster | null {
  const read = Object.values(servers).sort(
    (a, b) => (Date.parse(b.collectedAt) || 0) - (Date.parse(a.collectedAt) || 0),
  );
  if (read.length === 0) return null;
  const list = liveGuests(servers, nodeCount);
  const guests = list?.guests ?? [];
  return {
    readAt: list?.readAt ?? read[0]!.collectedAt,
    servers: read,
    guests,
    complete: list?.complete ?? false,
    setup: read.find((s) => s.setup)?.setup,
    ha: new Set(guests.filter((g) => g.check?.ha).map((g) => g.id)),
  };
}
