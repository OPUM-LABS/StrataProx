// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { allNodes, nodeInfo } from '../engine/networkRenderer.ts';
import { currentServer } from '../engine/updateRound.ts';
import { failedBetween } from '../engine/deadServer.ts';
import { countStates, isTold } from '../engine/serverState.ts';
import { namedNics } from '../model/nicNames.ts';
import { unfinished } from './unfinished.ts';
import { fullestOf } from '../engine/storageFill.ts';
import { stillToCome } from '../engine/moves.ts';
import type { Finding } from '../engine/rulesEngine.ts';
import { approvedBy } from '../engine/approval.ts';
import type { OpenItem } from '../engine/openItems.ts';
import type { CheckLine } from '../engine/verifyServers.ts';
import type { ProjectData } from '../model/schema.ts';
import { waitingChanges } from './pausedChange.ts';
import type { Strays } from './strays.ts';
import type { Urgency } from '../engine/lineHelp.ts';
import { serviceViews } from '../engine/services.ts';
import { liveGuests } from '../engine/guestCompare.ts';
import { guestTotals } from '../engine/guestList.ts';
import { isTestCopy } from '../engine/testCopy.ts';
import { currentReads } from '../model/serverFacts.ts';
import { runningState, statesOf } from './operation.ts';
import type { ProjectState } from './projectCard.ts';
import type { OpenRound } from './openRounds.ts';
import { localDay } from './routines.ts';
import { byUrgency, urgencyOf } from './verdict.ts';

/**
 * The first page of a project: the one thing to do next, what is open besides, and what happened
 * last. What comes first is a fixed order, so that it can be tested. Pure.
 */

/** Something that waits for somebody. */
export type HomeItem =
  /** A read found it wrong. */
  /** `asOf`: of a read nobody can be sure of any more. */
  | { kind: 'problem'; line: CheckLine; asOf?: string }
  /** Somebody began it on the servers: one of them may be empty meanwhile. */
  | { kind: 'round'; round: OpenRound }
  /** Nobody knows how the cluster is: never read, long ago, or the last attempt failed. */
  | { kind: 'read'; never: boolean; failed: boolean; before?: string | null }
  /** Tasks, and accepted risks to look at again. */
  | { kind: 'due'; count: number }
  /** What wears out or ends, on the running servers. */
  | { kind: 'warning'; finding: Finding }
  /** The deployment plan has something left; its own guide says what. */
  | { kind: 'plan' }
  /** Ordered for the open change, and not here yet. */
  | { kind: 'parcels'; left: number; of: number }
  /** The documents were filed before this change. */
  | { kind: 'refile'; change: string }
  /** A change was cancelled, and some of its steps are still done on the servers. */
  | { kind: 'left'; change: string; steps: number }
  /** Finished without these steps. */
  | { kind: 'undone'; change: string; steps: string[] }
  /** The new server is in, and the one it replaces is still there. */
  | { kind: 'leaves'; host: string }
  /** Moved off a server for the work on it, and not back. */
  | { kind: 'strays'; strays: Strays }
  /** The design lacks it. */
  | { kind: 'design'; item: OpenItem }
  /** What the design check says about a cluster that runs with it anyway. */
  | { kind: 'findings'; critical: number; warnings: number }
  /** Points open for a loss. */
  | { kind: 'loss'; open: number; total: number }
  /** Nobody has answered anything yet. */
  | { kind: 'begin' };

export interface HomeInput {
  state: ProjectState;
  /** The cluster stands, maybe with steps left. */
  inUse: boolean;
  /** Somebody has put something into the project. */
  begun: boolean;
  /** Of the last read, with the holes that are used in attacks and the storages soon full. */
  problems: readonly CheckLine[];
  rounds: readonly OpenRound[];
  readAt: string;
  doubt: boolean;
  /** The change that was finished after the last read. */
  before?: string | null;
  /** The last attempt to read did not work. */
  failed?: boolean;
  /** The server it is read through is off for the work on it: StrataProx asks again by itself. */
  waits?: boolean;
  due: number;
  warnings: readonly Finding[];
  /** The steps of the plan are not all done, and it is this cluster that is set up with it. */
  planLeft: boolean;
  /** The last change since the documents were filed. */
  refile?: string | undefined;
  /** What was ordered for the open change: pieces, and those that have come. */
  parcels?: { pieces: number; came: number } | undefined;
  half?: readonly HomeItem[];
  design: readonly OpenItem[];
  /** What the design check counts, as on its own page. */
  counts: { critical: number; warning: number };
  loss: { open: number; total: number };
}

export interface Home {
  /** null = nobody has to do anything now. */
  next: HomeItem | null;
  /** What is open besides, in its order. */
  open: HomeItem[];
}

/** What a running cluster can live with: named, but never the next step, or it would be for ever. */
const quiet = (i: HomeItem): boolean =>
  (i.kind === 'findings' && i.critical === 0) ||
  i.kind === 'loss' ||
  i.kind === 'parcels' ||
  (i.kind === 'round' && !!i.round.waits);

/** What was begun and is not finished, though nothing is open (lib/unfinished.ts). */
export const halfDone = (p: ProjectData): HomeItem[] =>
  unfinished(p).map((u): HomeItem => {
    switch (u.kind) {
      case 'left':
        return { kind: 'left', change: u.entry.name, steps: u.entry.left };
      case 'undone':
        return { kind: 'undone', change: u.entry.name, steps: u.entry.steps };
      default:
        return u;
    }
  });

/** The one thing to do next, and the rest. */
export function homeOfProject(p: HomeInput): Home {
  const items = homeItems(p);
  const first = items[0];
  // In a cluster that runs, an answer missing in the design can wait too.
  if (!first || quiet(first) || (p.inUse && first.kind === 'design'))
    return { next: null, open: items };
  return { next: first, open: items.slice(1) };
}

/** Everything that waits, what comes first at the top. */
function homeItems(p: HomeInput): HomeItem[] {
  if (!p.begun) return [{ kind: 'begin' }];
  const design = p.design.map((item): HomeItem => ({ kind: 'design', item }));
  const plan: HomeItem[] = p.planLeft ? [{ kind: 'plan' }] : [];
  // First the design: what is set up now would have to change.
  if (p.state === 'planned') return design.length > 0 ? design : plan;
  if (!p.inUse) return [...plan, ...design];

  // An old read is no proof, but what it found is still the best anybody knows: after the reading.
  const problems = byUrgency(p.problems);
  const lines = (when: Urgency) =>
    problems
      .filter((l) => urgencyOf(l) === when)
      .map((line): HomeItem => ({ kind: 'problem', line, ...(p.doubt && { asOf: p.readAt }) }));
  const round = (r: OpenRound): HomeItem => ({ kind: 'round', round: r });
  // A change that waits for a day needs nobody now.
  const waits = p.rounds.filter((r) => r.waits);
  const changes = p.rounds.filter((r) => r.kind === 'change' && !r.waits);
  const { critical, warning: warnings } = p.counts;
  // Something failed: its repair comes before what waits for it.
  const repairs = changes.filter((r) => r.repair);
  const begun = p.rounds.filter((r) => r.kind !== 'change' && r.kind !== 'waits' && !r.waits);
  /** Those behind the open change: they go on by themselves after it. */
  const behind = p.rounds.filter((r) => r.kind === 'waits');
  return [
    ...(p.doubt ? [] : lines('now')),
    ...repairs.map(round),
    ...begun.map(round),
    ...((p.doubt && !p.waits) || p.before
      ? [
          {
            kind: 'read',
            never: p.readAt === '',
            failed: p.failed === true,
            ...(p.before && { before: p.before }),
          } as const,
        ]
      : []),
    ...(p.doubt ? lines('now') : []),
    // Guests that are not where they belong, and a server that is to leave.
    ...(p.half ?? []).filter((x) => x.kind === 'strays' || x.kind === 'leaves'),
    // What is broken comes before what somebody has given up, and that before what is due every month.
    ...lines('today'),
    ...(p.half ?? []).filter((x) => x.kind !== 'strays' && x.kind !== 'leaves'),
    // What the design check calls critical is no warning among others.
    ...(critical > 0 ? [{ kind: 'findings', critical, warnings } as const] : []),
    ...(p.due > 0 ? [{ kind: 'due', count: p.due } as const] : []),
    ...changes.filter((r) => !r.repair).map(round),
    ...behind.map(round),
    ...plan,
    ...(p.parcels && p.parcels.came < p.parcels.pieces ? [{ kind: 'parcels', left: p.parcels.pieces - p.parcels.came, of: p.parcels.pieces } as const] : []), // prettier-ignore
    ...(p.refile === undefined ? [] : [{ kind: 'refile', change: p.refile } as const]),
    ...lines('week'),
    ...(p.doubt ? [] : p.warnings.map((finding): HomeItem => ({ kind: 'warning', finding }))),
    ...(critical === 0 && warnings > 0 ? [{ kind: 'findings', critical, warnings } as const] : []),
    ...p.design
      .filter((i) => i.kind !== 'finding')
      .map((item): HomeItem => ({ kind: 'design', item })),
    ...(p.loss.open > 0 ? [{ kind: 'loss', ...p.loss } as const] : []),
    ...waits.map(round),
  ];
}

// ----------------------------------------------------------------- what happened last

export type HomeEvent = {
  /** A time, or only a day (`2026-12-25`) where no more was kept. */
  at: string;
  who: string;
} & (
  | { kind: 'created' | 'deployed' | 'handedOver' }
  | { kind: 'approved' }
  | { kind: 'changeBegun' | 'changeWaits'; name: string }
  /** A server failed, between two reads; `at` is the later one. */
  | { kind: 'serverFailed'; name: string; from: string }
  /** It answered again, at the latest then. */
  | { kind: 'serverBack'; name: string }
  /** `half`: the old server still has to leave, in a change of its own. */
  | { kind: 'changeDone'; name: string; half?: true }
  | { kind: 'changeLeft'; name: string; steps: number }
  | { kind: 'task'; title: string; ok: boolean }
  | { kind: 'restore'; name: string; ok: boolean }
  | { kind: 'test'; step: string; ok: boolean }
  /** What somebody changed in the project that day, as keys of whatChanged.ts. */
  | { kind: 'edited'; keys: string[] }
);

/** The day of a time, in the reader's own time zone. */
export const eventDay = (at: string): string => {
  if (at.length === 10) return at;
  return localDay(new Date(at));
};

/** Servers that are off now, and those that were replaced: “when did it fail?” has one answer (round 31). */
function failures(p: ProjectData): HomeEvent[] {
  const of = (name: string, f: { from: string; until: string }): HomeEvent => ({ kind: 'serverFailed', at: f.until, from: f.from, name, who: '' }); // prettier-ignore
  const { config, servers } = runningState(p);
  const replaced = p.change?.failed && p.change.repair?.kind === 'server' ? { node: p.change.repair.node, failed: p.change.failed, before: p.change.before } : null; // prettier-ignore
  const out1 = new Set([p.updateRound ? currentServer(p.updateRound) : null, replaced?.node]);
  // Those that are over as well: each is kept with its server (round 32).
  const over = Object.values(p.servers ?? {}).flatMap(
    (f) =>
    (f.outages ?? []).flatMap((o): HomeEvent[] => (o.back ? [of(f.host, o), { kind: 'serverBack', at: o.back, name: f.host, who: '' }] : [])), // prettier-ignore
  );
  return [
    ...over,
    ...allNodes(config).flatMap((n) => {
      const f = out1.has(n.index) ? null : failedBetween(config, servers, n.index);
      return f ? [of(n.hostname, f)] : [];
    }),
    ...(replaced ? [of(nodeInfo(replaced.before, replaced.node).hostname, replaced.failed)] : []),
    ...(p.history ?? []).flatMap((h) =>
      h.failed && h.replaced ? [of(h.replaced.host, h.failed)] : [],
    ),
  ];
}

/** What the project itself remembers, the newest first. */
export function homeEvents(p: ProjectData, edits: readonly HomeEvent[] = []): HomeEvent[] {
  const { meta } = p.config;
  const out: HomeEvent[] = [
    { kind: 'created', at: meta.createdAt, who: '' },
    ...(p.deployed?.complete ? [{ kind: 'deployed', at: p.deployed.at, who: '' } as const] : []),
    ...failures(p),
    ...(p.recordSigned
      ? [{ kind: 'handedOver', at: p.handover?.kept?.signedAt ?? p.recordSigned, who: '' } as const]
      : []),
    ...(p.approval
      ? [{ kind: 'approved', at: p.approval.at, who: approvedBy(p.approval) } as const]
      : []),
    ...(p.change
      ? [{ kind: 'changeBegun', at: p.change.startedAt, name: p.change.name, who: '' } as const]
      : []),
    ...waitingChanges(p.change).map(
      ({ change: c }) => ({ kind: 'changeWaits', at: c.startedAt, name: c.name, who: '' }) as const,
    ),
    ...(p.history ?? []).map((h) =>
      h.left === undefined
        ? ({ kind: 'changeDone', at: h.finishedAt, name: h.name, who: '', ...(h.then && { half: true as const }) } as const) // prettier-ignore
        : ({
            kind: 'changeLeft',
            at: h.finishedAt,
            name: h.name,
            steps: h.left,
            who: h.by ?? '',
          } as const),
    ),
    // What a read ticked by itself was done by nobody, night after night.
    ...(p.taskLog ?? [])
      .filter((e) => e.by !== 'read' && e.title !== '')
      .map(
        (e) =>
          ({ kind: 'task', at: e.day, title: e.title, ok: e.result === 'ok', who: e.who }) as const,
      ),
    ...(p.restoreTests?.done ?? []).map(
      (r) =>
        ({ kind: 'restore', at: r.day, name: r.name, ok: r.result === 'ok', who: '' }) as const,
    ),
    ...Object.entries(p.testResults ?? {})
      .filter(([, r]) => r.result !== 'skipped')
      .map(
        ([step, r]) =>
          ({ kind: 'test', at: r.at, step, ok: r.result === 'passed', who: '' }) as const,
      ),
    ...edits,
  ];
  return newestFirst(out);
}

/** Of one day, what has a time comes before what only has the day; else the last one recorded. */
export const newestFirst = (list: readonly HomeEvent[]): HomeEvent[] =>
  list
    .map((e, i) => ({ e, i, day: eventDay(e.at) }))
    .sort((a, b) => b.day.localeCompare(a.day) || time(b.e) - time(a.e) || b.i - a.i)
    .map((x) => x.e);
/** What was edited is told once for the day: its last time says nothing of the rest. */
// The project was begun before everything that happened in it, also on its first day.
const time = (e: HomeEvent): number => (e.kind === 'created' ? -1 : e.at.length === 10 || e.kind === 'edited' ? 0 : Date.parse(e.at) || 0); // prettier-ignore

// ------------------------------------------------------ who changed what, day by day

/** A kept version of the project; the one of now has no number. */
export interface Version {
  revision: number | null;
  savedAt: string;
  byRead?: boolean | undefined;
  by?: string | undefined;
}
export interface EditDay {
  at: string;
  who: string;
  /** The version to compare with; the others where that one is of another project. */
  before: Version[];
  after: Version;
}
const EDIT_DAYS = 3;
/** So often two can take turns on one day before it is told as one, without a name. */
const MOST_TURNS = 12;

/** The last days somebody changed the project, from its versions, the newest first. */
export function editDays(all: readonly Version[]): EditDay[] {
  const list = all.map((v) => ({ v, day: eventDay(v.savedAt) }));
  const days = [...new Set(list.filter((x) => !x.v.byRead).map((x) => x.day))];
  return days
    .sort((a, b) => b.localeCompare(a))
    .slice(0, EDIT_DAYS)
    .flatMap((day): EditDay[] => {
      const own = list.filter((x) => x.day === day).map((x) => x.v);
      const after = own[0]!;
      // Begun that day: compared with the first version there is.
      const earlier = list.find((x) => x.day < day)?.v;
      const before = [...(earlier ? [earlier] : []), ...own.slice(1).reverse()];
      if (before.length === 0) return [];
      const saved = own.filter((v) => !v.byRead);
      const people = new Set(saved.flatMap((v) => (v.by ? [v.by] : [])));
      if (people.size <= 1) return [{ at: after.savedAt, who: [...people].join(), before, after }];
      // Several worked on it: each is named beside what they did themselves, never beside the rest.
      const out: EditDay[] = [];
      own.forEach((v, i) => {
        if (v.byRead || own[i - 1]?.by === v.by) return;
        let end = i;
        while (own[end + 1] && own[end + 1]!.by === v.by) end++;
        const was = own[end + 1] ?? earlier;
        if (was) out.push({ at: v.savedAt, who: v.by ?? '', before: [was], after: v });
      });
      return out.length <= MOST_TURNS ? out : [{ at: after.savedAt, who: '', before, after }];
    });
}

/** Told by an event of its own, or kept by the page itself: most ticks come from a read. */
const TOLD = new Set(['checklistState', 'history', 'change', 'taskLog', 'routinesDone', 'restoreTests', 'testResults', 'deployed', 'ranWith', 'approval', 'recordSigned', 'handover', 'config.meta']); // prettier-ignore
export const editedKeys = (keys: readonly string[]): string[] => keys.filter((k) => !TOLD.has(k));

// ------------------------------------------------------------------ the cluster as read

export interface HomeFacts {
  /** Servers of the cluster, and those online; null = no read tells. */
  servers: number;
  online: number | null;
  /** New ones that no read has seen yet: whether they run, nobody knows. */
  unread: number;
  guests: { planned: number; memoryGb: number; all: number | null; on: number };
  /** The storage with the least room left. */
  fullest: { id: string; share: number } | null;
  services: { on: number; all: number };
  /** Network ports read on a server, where that is fewer than in the design; null = as designed. */
  ports: number | null;
}

function fewerPorts(config: ProjectData['config'], reads: ReturnType<typeof currentReads>) {
  const less = Object.entries(reads).flatMap(([n, f]) => (f.nics.length > 0 && f.nics.length < namedNics(config, Number(n)).length ? [f.nics.length] : [])); // prettier-ignore
  return less.length > 0 ? Math.min(...less) : null;
}

/** What the last read tells about the cluster as it runs. */
export function homeFacts(project: ProjectData, now: number): HomeFacts {
  const { config, servers } = runningState(project);
  const states = statesOf(project);
  const reads = currentReads(servers);
  const count = config.cluster.deployment === 'cluster' ? config.cluster.nodeCount : 1;
  // The copy of a restore test is none of the guests.
  const live = liveGuests(reads, count)?.guests.filter((g) => !isTestCopy(g)) ?? null;
  const totals = guestTotals(project.guests);
  // Those on the list to move here are planned too, though none has its own page yet.
  const coming = stillToCome(project.moves ?? [], new Set(project.guests.map((g) => g.id)));
  const services = serviceViews(project, now);
  return {
    servers: count,
    online: isTold(states) ? countStates(states).on : null,
    unread: countStates(states).new,
    guests: {
      planned: totals.count + coming.length,
      memoryGb: totals.memoryGb + coming.reduce((sum, m) => sum + m.memoryGb, 0),
      ...{ all: live?.length ?? null, on: live?.filter((g) => g.running).length ?? 0 },
    },
    fullest: fullestOf(servers),
    ports: fewerPorts(config, reads),
    services: { on: services.filter((s) => s.state === 'on').length, all: services.length },
  };
}
