// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import type { ProjectConfig, ProjectData } from '../model/schema.ts';
import { currentReads, type ServerFacts } from '../model/serverFacts.ts';
import { matchNode } from './serverImport.ts';

/**
 * Whether what was read is of another cluster than the project: names alone do not tell, as every
 * lab has a pve1. Pure.
 */

type Servers = Record<string, ServerFacts>;

const macsOf = (f: ServerFacts) =>
  f.nics.map((n) => n.mac.toLowerCase()).filter((m) => /[1-9a-f]/.test(m));

/** The same machine: one of its network cards, or where they are not known, its name. */
export function sameMachine(a: ServerFacts, b: ServerFacts): boolean {
  const [mine, theirs] = [macsOf(a), macsOf(b)];
  if (mine.length > 0 && theirs.length > 0) return mine.some((m) => theirs.includes(m));
  if (a.host.toLowerCase() !== b.host.toLowerCase()) return false;
  return !a.cluster || !b.cluster || a.cluster.name === b.cluster.name;
}

const clusters = (list: readonly ServerFacts[]) =>
  new Set(list.flatMap((f) => (f.cluster?.name ? [f.cluster.name] : [])));

/**
 * `planned`: the read goes into the design, where names may still differ. Without an earlier read
 * there is nothing to tell by then, and somebody decides on each server anyway.
 */
export function isOtherCluster(
  { config, servers, change }: Pick<ProjectData, 'config' | 'servers' | 'change'>,
  reads: readonly ServerFacts[],
  planned = false,
): boolean {
  if (reads.length === 0) return false;
  const now = currentReads(servers);
  const known = Object.values(now);
  const nodeOf = (f: ServerFacts) => {
    // One that leaves is only in the design from before the change.
    const of = (c: ProjectConfig | undefined) => (c ? matchNode(c, f) : null);
    return of(change?.before) ?? of(config);
  };
  if (known.length === 0) return !planned && reads.every((f) => nodeOf(f) === null);
  // One of them is enough: a server may be new, or have been replaced.
  if (reads.some((r) => known.some((k) => sameMachine(k, r)))) return false;
  const there = (f: ServerFacts) => now[String(nodeOf(f))];
  if (reads.some((f) => there(f) !== undefined)) return true;
  const [mine, theirs] = [clusters(known), clusters(reads)];
  if (mine.size > 0 && theirs.size > 0) return ![...theirs].some((n) => mine.has(n));
  return reads.every((f) => nodeOf(f) === null);
}

/** Another machine stands where one was: the state before is worth keeping. */
export const machinesChanged = (before: Servers, after: Servers): boolean =>
  Object.entries(before).some(([node, f]) => {
    const now = after[node];
    return now !== undefined && !sameMachine(f, now);
  });
