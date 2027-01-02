// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import type { ChangeLog, ProjectConfig, ProjectData, UpdateRound } from '../model/schema.ts';
import { currentReads, type ServerFacts } from '../model/serverFacts.ts';
import { allNodes } from './networkRenderer.ts';

/**
 * How each server is, decided here and nowhere else. Until January 2027 eight files asked the reads
 * for themselves, each by a rule of its own, and the pages and papers contradicted each other.
 *
 * Two questions are kept apart: what the reads tell (`powers`), and what that means in this project
 * (`serverStates`): one that is off is a fault, out for the work on it, or the dead one that is
 * being replaced. Whoever shows a server handles every `ServerIs`; the compiler sees to it. Pure.
 */

type Reads = Record<string, ServerFacts>;

// --------------------------------------------------------------------- what the reads tell

export type Power =
  | { is: 'on' | 'off'; at: string }
  /** It was read, and the cluster that was read does not have it. */
  | { is: 'outside'; at: string }
  /** No read tells. */
  | { is: 'unread' };

const time = (at: string): number => Date.parse(at) || 0;
const newestOf = (list: readonly ServerFacts[]): ServerFacts | undefined =>
  list.toSorted((a, b) => time(b.collectedAt) - time(a.collectedAt))[0];

export interface Powers {
  of: (host: string) => Power;
  /** All that are off, also those the design does not have. */
  off: ReadonlySet<string>;
  /** The names of the newest read that tells who is online; null = none does. */
  members: readonly string[] | null;
  /** When that one was made; '' = none. */
  at: string;
}

/** Reads made in one go lie this close together. */
const ONE_GO_MS = 15 * 60_000;

/**
 * The newest word about each server counts: that of the others, or its own where it is newer. Of
 * the reads made in one go the side with the majority is right: a server that is cut off answers as
 * well, and calls all the others off.
 */
export function powers(servers: Reads): Powers {
  const reads = Object.values(currentReads(servers));
  // Reads of a service before v2 may lack the part.
  const told = reads.filter((f) => (f.live as ServerFacts['live'] | undefined)?.online != null);
  const last = newestOf(told);
  // The last one to answer has no majority. A read that had one is right only where it does not count
  // that server: one that still does is from before, and in it all is well that is gone (round 30).
  const before = (f: ServerFacts) => last?.live.quorate === false && f.live.online!.includes(last.host); // prettier-ignore
  const newest = newestOf(told.filter((f) => f.live.quorate !== false && !before(f) && time(last!.collectedAt) - time(f.collectedAt) <= ONE_GO_MS)) ?? last; // prettier-ignore
  const online = new Set(newest?.live.online);
  // One that was taken out while it was off stands in no list any more: its old read names the cluster.
  const mine = new Set([
    ...(newest?.cluster?.nodes ?? []),
    ...reads.flatMap((f) => (f.cluster && f.cluster.name === newest?.cluster?.name ? [f.host] : [])), // prettier-ignore
  ]);
  const of = (host: string): Power => {
    if (newest && online.has(host)) return { is: 'on', at: newest.collectedAt };
    const own = newestOf(reads.filter((f) => f.host === host));
    if (!newest) return own ? { is: 'on', at: own.collectedAt } : { is: 'unread' };
    if (mine.has(host))
      // It answers and has no majority: alone, and for the cluster as good as off.
      return own && own.live.quorate !== false && time(own.collectedAt) > time(newest.collectedAt)
        ? { is: 'on', at: own.collectedAt }
        : { is: 'off', at: newest.collectedAt };
    return own ? { is: 'outside', at: own.collectedAt } : { is: 'unread' };
  };
  return {
    of,
    off: new Set([...mine].filter((h) => of(h).is === 'off')),
    members: newest ? [...online] : null,
    at: newest?.collectedAt ?? '',
  };
}

/** Servers the newest read calls off: what they said themselves is from before. */
export const offNow = (servers: Reads): ReadonlySet<string> => powers(servers).off;

/**
 * Whether the cluster has its majority; null = not told. Of the reads made in one go what one
 * server knows to be wrong counts, whatever another did not tell. A server that is off now, or a
 * read from before, says nothing about it any more.
 */
export function quorateNow(servers: Reads): boolean | null {
  const { off } = powers(servers);
  const all = Object.values(currentReads(servers)).filter((f) => !off.has(f.host));
  const last = newestOf(all);
  const told = all
    .filter((f) => time(last!.collectedAt) - time(f.collectedAt) <= ONE_GO_MS)
    .map((f) => f.live.quorate);
  return told.includes(false) ? false : told.length === 0 || told.includes(null) ? null : true;
}

// --------------------------------------------------------------------- the round it is out for

/** The server whose turn it is in an open round, from when its guests have left it; 0 = none. */
export function outNow(r: ProjectData['updateRound'] | ProjectData['nicRound']): number {
  if (!r || r.part === 'empty') return 0;
  return r.order.find((n) => !r.done[String(n)] && !r.skipped.includes(n)) ?? 0;
}

/** It takes a moment until a server that was told to switch off is off: a read before that says nothing. */
const GOING_MS = 60_000;
export const goneSince = (r: Pick<UpdateRound, 'away' | 'since'>): string =>
  new Date(Date.parse(r.away ?? r.since) + GOING_MS).toISOString();

// --------------------------------------------------------------------- what it means here

export type ServerIs =
  | 'on'
  /** Off, and nobody has said why. */
  | 'off'
  /** Off for the work on it, or switched off from here since the last read. */
  | 'out'
  /** It died, and the open change puts another one in its place. */
  | 'dead'
  /** It came with a change that was finished after the last read: nobody has looked yet. */
  | 'new'
  /** It was read, and has not joined the cluster. */
  | 'outside'
  | 'unread';

export interface ServerState {
  node: number;
  /** As it calls itself, or as it is planned. */
  host: string;
  is: ServerIs;
  /** When that was seen; '' = never. */
  at: string;
  facts: ServerFacts | null;
}

/** What of a project decides besides the reads: hand over the project itself. */
export interface Known {
  history?: readonly ChangeLog[] | undefined;
  change?: ProjectData['change'];
  updateRound?: ProjectData['updateRound'];
  nicRound?: ProjectData['nicRound'];
}
/** `config` and `servers` are those of the cluster as it runs. */
export interface Situation extends Known {
  config: ProjectConfig;
  servers: Reads;
}

export function serverStates(p: Situation): ServerState[] {
  const reads = currentReads(p.servers);
  const power = powers(p.servers);
  const round = p.updateRound ?? p.nicRound;
  const turn = outNow(round);
  const dead = p.change?.repair?.kind === 'server' ? p.change.repair.node : 0;
  const since = power.at || (newestOf(Object.values(reads))?.collectedAt ?? '');
  const changed = since !== '' && (p.history ?? []).some((h) => h.left === undefined && time(h.finishedAt) > time(since)); // prettier-ignore
  return allNodes(p.config).map(({ index: node, hostname }): ServerState => {
    const facts = reads[String(node)] ?? null;
    const host = facts?.host || hostname;
    const now = power.of(host);
    const at = now.is === 'unread' ? '' : now.at;
    const say = (is: ServerIs): ServerState => ({ node, host, is, at, facts });
    if (now.is === 'on') {
      // Switched off from here since: the read that calls it online is from before.
      const gone = node === turn && round?.away !== undefined && time(now.at) <= time(goneSince(round)); // prettier-ignore
      return say(gone ? 'out' : 'on');
    }
    if (now.is === 'off') return say(node === turn ? 'out' : node === dead ? 'dead' : 'off');
    if (now.is === 'unread' && changed) return say('new');
    return say(now.is);
  });
}

/** How many there are of each. */
export function countStates(list: readonly ServerState[]): Record<ServerIs, number> {
  const n: Record<ServerIs, number> = { on: 0, off: 0, out: 0, dead: 0, new: 0, outside: 0, unread: 0 }; // prettier-ignore
  for (const s of list) n[s.is]++;
  return n;
}

/** A read tells of the servers at all: else a count of them would say that none runs. */
export const isTold = (list: readonly ServerState[]): boolean =>
  list.some((s) => s.is !== 'unread' && s.is !== 'new');
