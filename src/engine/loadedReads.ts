// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import type { ServerFacts } from '../model/serverFacts.ts';
import type { CollectorParse } from './collector.ts';

/** The list of reads that are loaded but not in the project yet: each server once. Pure. */

export interface LoadedRead {
  id: number;
  source: string;
  /** Its host name; '' = the file does not tell. */
  host: string;
  parse: CollectorParse;
  /** Planned server chosen by hand; null = matched by host name or number. */
  node: number | null;
  applied: boolean;
  /** An older read of the same server was loaded after this one, and left out. */
  olderLeftOut?: boolean;
}

const timeOf = (f: ServerFacts) => Date.parse(f.collectedAt) || 0;
export const isNewer = (a: ServerFacts, b: ServerFacts): boolean => timeOf(a) > timeOf(b);

/** Servers that were just installed can all have the same name, but never the same port. */
export function sameServer(a: ServerFacts, b: ServerFacts): boolean {
  if (a.host.toLowerCase() !== b.host.toLowerCase()) return false;
  const macs = (f: ServerFacts) => f.nics.map((n) => n.mac.toLowerCase()).filter(Boolean);
  const mine = new Set(macs(a));
  const other = macs(b);
  return mine.size === 0 || other.length === 0 || other.some((m) => mine.has(m));
}

const sameFailure = (a: LoadedRead, b: LoadedRead) =>
  a.host || b.host ? a.host.toLowerCase() === b.host.toLowerCase() : a.source === b.source;

/** `next` after `list`: the newest read of a server takes the place of the one before. */
export function withRead(list: readonly LoadedRead[], next: LoadedRead): LoadedRead[] {
  const { parse } = next;
  if (!parse.ok) return [...list.filter((l) => l.parse.ok || !sameFailure(l, next)), next];
  // What failed for this server before is solved now.
  const rest = list.filter((l) => l.parse.ok || !l.host || !sameFailure(l, next));
  const at = rest.findIndex((l) => l.parse.ok && sameServer(l.parse.value, parse.value));
  const old = rest[at];
  if (!old?.parse.ok) return [...rest, next];
  const left = isNewer(old.parse.value, parse.value)
    ? { ...old, olderLeftOut: true }
    : { ...next, node: old.node };
  return rest.map((l, i) => (i === at ? left : l));
}
