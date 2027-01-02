import { asAccepted } from '../lib/operation.ts';
import { disproved } from '../engine/repairProof.ts';
import { believed } from '../lib/changeNext.ts';
import { objections } from '../engine/objections.ts';
import { currentServer } from '../engine/updateRound.ts';
import { useSyncExternalStore } from 'react';
import { provenSteps } from '../engine/changeChecks.ts';
import { buildChangePlan } from '../engine/changePlan.ts';
import { readCollectorFile } from '../engine/collector.ts';
import { isDone } from '../engine/deploymentPlan.ts';
import { allNodes, nodeInfo } from '../engine/networkRenderer.ts';
import { isOtherCluster } from '../engine/otherCluster.ts';
import { liveGuests, sameKind } from '../engine/guestCompare.ts';
import { matchNode } from '../engine/serverImport.ts';
import type { CheckLine } from '../engine/verifyServers.ts';
import { MESSAGES, type Locale } from '../i18n/index.ts';
import type { Into } from '../lib/pendingReads.ts';
import type { Change } from '../model/schema.ts';
import { currentReads, type ServerFacts } from '../model/serverFacts.ts';
import { askForeign } from './foreignRead.ts';
import { addReads } from './loadedReads.ts';
import { projectLibrary } from './projectLibrary.ts';
import { projectStore } from './projectStore.ts';

/** Everything the collector wrote goes into a project here, whichever page it was read on. */

export interface CollectorText {
  source: string;
  text: string;
  /** The connected server that read it. */
  connection?: string;
}

/** What the last read brought; a page shows what of it did not work. */
export interface ReadOutcome {
  project: string;
  into: Into;
  at: number;
  lines: CheckLine[];
  /** The steps of the open change it showed as done; null = no change was open. */
  ticked: string[] | null;
  /** That change. */
  change?: string;
}

/** Keeps collector files as the servers' newest read, without changing the plan. */
export function storeReads(
  project: string,
  items: readonly CollectorText[],
  locale: Locale,
): CheckLine[] {
  const out: CheckLine[] = [];
  // Another project was opened while it ran: it is not about that one.
  if (projectLibrary().getIndex().activeId !== project) return out;
  const t = MESSAGES[locale];
  const c = t.output.check;
  const { config, change, storeServer, storeBackupServer, completeByRead } =
    projectStore.getState();
  for (const { source, text } of items)
    for (const { host, parse, backup } of readCollectorFile(text)) {
      if (backup) storeBackupServer(backup);
      if (!parse.ok && parse.error === 'backupServer') {
        out.push({ state: 'pass', text: c.backupServer(backup!.host) });
        continue;
      }
      if (!parse.ok) {
        const e = t.wizard.inventory.errors;
        const dead = change?.repair?.kind === 'server' ? nodeInfo(change.before, change.repair.node).hostname : ''; // prettier-ignore
        // Somebody works on it: that it does not answer is what they wanted.
        const work = projectStore.getState().updateRound;
        const out1 = work && work.part !== 'empty' ? currentServer(work) : null;
        if (
          parse.error === 'unreachable' &&
          out1 !== null &&
          host === nodeInfo(config, out1).hostname
        ) {
          out.push({ state: 'unknown', text: t.engine.change.checks.outNow(host) });
          continue;
        }
        // It is unplugged, as its plan wants it.
        if (parse.error === 'unreachable' && dead !== '' && host === dead) {
          out.push({ state: 'unknown', text: c.replacing(dead) });
          continue;
        }
        const why =
          parse.error === 'unreachable' ? e.unreachable(parse.detail ?? '') : e[parse.error];
        out.push({ state: 'fail', text: `${host || source}: ${why}` });
        continue;
      }
      // While a change is open, a server that leaves is only known from the state before.
      const before = change && matchNode(change.before, parse.value);
      const node = before ?? matchNode(config, parse.value);
      if (node === null) {
        out.push({ state: 'fail', text: c.unmatched(parse.value.host) });
        continue;
      }
      storeServer(node, parse.value);
      const planned = nodeInfo(before && change ? change.before : config, node).hostname;
      out.push({ state: 'pass', text: c.loaded(parse.value.host, planned) });
    }
  if (out.some((l) => l.state === 'pass')) {
    completeByRead();
    haFollows(change);
  }
  return out;
}

/**
 * A change that switches high availability on or off does it guest by guest on the servers. The
 * project follows what they say, or the page of each guest would want it undone (round 29).
 */
function haFollows(change: Change | undefined): void {
  const { config, servers, guests } = projectStore.getState();
  if (!change || change.before.cluster.haRequired === config.cluster.haRequired) return;
  const live = liveGuests(servers, config.cluster.nodeCount);
  const next = guests.map((g) => {
    const ha = live?.guests.find((l) => l.id === g.id && sameKind(g, l))?.check?.ha;
    return ha === undefined || g.draft || ha === g.ha ? g : { ...g, ha };
  });
  if (next.some((g, i) => g !== guests[i])) projectStore.setState({ guests: next });
}

/** So fresh is a read that has just come. */
const JUST_NOW_MS = 3 * 60_000;
/** Ticks the steps of an open change that the servers show as done; their titles. */
function tickChange(change: Change, at: number, locale: Locale): string[] {
  const { config, servers, backupServer, tickSteps, untickSteps, guests } = projectStore.getState(); // prettier-ignore
  let { checklistState } = projectStore.getState();
  const plan = buildChangePlan(config, change, locale, servers, backupServer, guests);
  // A step of a disk that was ticked and is not done: the tick goes, or it would count again once the
  // steps before it are done, although nobody has done this one.
  const own = change.repair && servers[String(change.repair.node)];
  if (own && at - Date.parse(own.collectedAt) < JUST_NOW_MS) {
    const not = disproved(plan.change, (k) => isDone(checklistState, k), change, config, currentReads(servers)); // prettier-ignore
    // What comes after the repair was ticked for a state that is not there.
    if (not.length > 0) untickSteps([...not, ...plan.after].map((s) => s.key));
    ({ checklistState } = projectStore.getState());
  }
  // A tick the servers speak against is no step that is done: what comes after it waits.
  const against = objections([...plan.change, ...plan.after], (k) => isDone(checklistState, k), change, config, servers, locale, guests); // prettier-ignore
  const ticks = believed(checklistState, against);
  const done = (key: string) => isDone(ticks, key);
  const proven = (c: Change) => provenSteps(plan, c, config, servers, (s) => done(s.key), at, locale, guests, (reads) => asAccepted(projectStore.getState(), reads, locale)); // prettier-ignore
  const seen = [...new Set([...(change.seen ?? []), ...proven(change).filter((k) => plan.change.some((s) => s.key === k))])]; // prettier-ignore
  if (seen.length !== (change.seen?.length ?? 0)) projectStore.setState((s) => (s.change ? { change: { ...s.change, seen } } : {})); // prettier-ignore
  const keys = proven({ ...change, seen }).filter(
    // Also one somebody has unticked: a read that came since shows it as done (round 31).
    (k) => checklistState[k] !== true,
  );
  tickSteps(keys);
  return [...plan.before, ...plan.change, ...plan.after]
    .filter((s) => keys.includes(s.key))
    .map((s) => s.title);
}

let last: ReadOutcome | null = null;
const listeners = new Set<() => void>();
const set = (next: ReadOutcome | null) => {
  last = next;
  for (const l of listeners) l();
};

/** Takes a read in for the project it was made for, and says what came of it. */
export function takeIn(
  project: string,
  items: readonly CollectorText[],
  into: Into,
  locale: Locale,
): ReadOutcome {
  const { change } = projectStore.getState();
  const at = Date.now();
  // Parts of one read come one after the other: the backup server beside the cluster.
  const same = last !== null && last.project === project && last.into === into && at - last.at < 5000; // prettier-ignore
  const before = same ? last! : null;
  const lines =
    into === 'design' ? addReads(project, items, locale) : storeReads(project, items, locale);
  const read = into === 'state' && lines.some((l) => l.state === 'pass');
  const ticked = read && change ? tickChange(change, at, locale) : null;
  const outcome: ReadOutcome = {
    ...{ project, into, at, lines: [...(before?.lines ?? []), ...lines] },
    ticked: ticked ? [...(before?.ticked ?? []), ...ticked] : (before?.ticked ?? null),
    ...(change && { change: change.startedAt }),
  };
  set(outcome);
  return outcome;
}

/**
 * Takes a read in, but asks first when it is of another cluster: it would replace the facts of these
 * servers, and what is built on them. `then` follows once it is in, `left` when it stays out.
 */
export function offerRead(
  project: string,
  items: readonly CollectorText[],
  into: Into,
  locale: Locale,
  { then, left }: { then?: () => void; left?: () => void } = {},
): void {
  const take = () => {
    takeIn(project, items, into, locale);
    then?.();
  };
  const now = projectStore.getState();
  const reads = items.flatMap(({ text }) =>
    readCollectorFile(text).flatMap(({ parse }) => (parse.ok ? [parse.value] : [])),
  );
  const other =
    projectLibrary().getIndex().activeId === project &&
    isOtherCluster(now, reads, into === 'design');
  if (!other) return take();
  const own = Object.values(currentReads(now.servers));
  const about = (list: readonly ServerFacts[]) => ({
    cluster: list.find((f) => f.cluster?.name)?.cluster?.name ?? '',
    hosts: list.map((f) => f.host).sort(),
  });
  askForeign({
    project,
    read: about(reads),
    own:
      own.length > 0
        ? about(own)
        : {
            cluster: now.config.cluster.clusterName,
            hosts: allNodes(now.config).map((n) => n.hostname),
          },
    take,
    leave: () => left?.(),
  });
}

/** Another read begins: what the one before said is no longer of interest. */
export const forgetOutcome = (): void => void (last && set(null));

const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => void listeners.delete(l);
};
export function useReadOutcome(project: string): ReadOutcome | null {
  const outcome = useSyncExternalStore(subscribe, () => last);
  return outcome?.project === project ? outcome : null;
}
