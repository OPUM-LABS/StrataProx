// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { disksAfter } from '../engine/diskRoles.ts';
import type { Guest } from '../model/guests.ts';
import type { Change, PausedChange, ProjectConfig, ProjectData } from '../model/schema.ts';
import { allNodes } from '../engine/networkRenderer.ts';
import { mergeValues } from './mergeProjects.ts';
import { fitOf, withPrepared } from './prepared.ts';

/**
 * Something fails while a change is open: the repair comes first, on the cluster as it was before
 * the change, and the change waits beside it with its target and its ticks. Once the repair is
 * finished or cancelled, it goes on where it stood. Pure.
 */

type Ticks = Record<string, boolean>;
const isOfChange = (key: string) => key.startsWith('change.');

/** The open change as it waits. */
export const pausedOf = (
  p: Pick<ProjectData, 'config' | 'guests' | 'checklistState'>,
  change: Change,
): PausedChange => {
  const inner = change.paused && { ...change.paused, change: { ...change.paused.change } };
  if (inner) delete inner.change.paused;
  return {
    change: { ...change, paused: inner },
    config: p.config,
    guests: p.guests,
    ticks: Object.fromEntries(Object.entries(p.checklistState).filter(([k]) => isOfChange(k))),
  };
};

/** Steps of it that are done already: they have changed something on the servers. */
export const doneOf = (p: PausedChange): number => doneSteps(p.ticks).length;
/** Keys of the steps between before and after that are ticked. */
export const doneSteps = (ticks: Ticks): string[] =>
  Object.entries(ticks)
    // Whoever only looked has changed nothing on a server, and has nothing to take back.
    .filter(
      ([k, v]) =>
        v && isOfChange(k) && !/^change\.(before|after)\.|\.(find|dead|uses|anew)$/.test(k),
    )
    .map(([k]) => k);

/** All of them, as the stages of the change count them. */
export const tickedSteps = (ticks: Ticks): number =>
  Object.entries(ticks).filter(([k, v]) => v && isOfChange(k)).length;

/** Everything that waits, the one that goes on next first. */
export const waitingChanges = (change: Change | undefined): PausedChange[] =>
  change?.paused ? [change.paused, ...waitingChanges(change.paused.change)] : [];
/** Two can wait: a repair, and the change behind it. */
export const canWait = (change: Change): boolean => waitingChanges(change).length < 2;

/** Of this dead server something is gone already: its Ceph disks, its place in the cluster. */
const isGone = (host: string, done: readonly string[]) =>
  done.some((k) =>
    [`change.repair.${host}.ceph`, `change.repair.${host}.leave`, `change.add.${host}`].some(
      (id) => k === id || k.startsWith(`${id}.`),
    ),
  );

/** The switches as they were drawn for it: which ports it needs beyond them must not be forgotten. */
function withDrawn(to: Switches, { drawn }: Switches): Switches {
  const next = { ...to };
  if (drawn) next.drawn = drawn;
  else delete next.drawn;
  return next;
}
type Switches = ProjectConfig['network']['switch'];

/** Ticks that no longer hold: the health is looked at once more, and a new server has nothing yet. */
function ticksAfter(ticks: Ticks, replaced: string | undefined): Ticks {
  return Object.fromEntries(
    Object.entries(ticks).filter(
      ([k]) => k !== 'change.before.health' && !(replaced && k.split('.').includes(replaced)),
    ),
  );
}

/**
 * The change that waited, open again, on the cluster as it is now. What was edited meanwhile stays,
 * unless the change is about the very same. `done`: the steps of the repair that were ticked when it
 * was cancelled; null = it was finished. Half a repair has changed the servers as well.
 */
export function resumed(
  now: Pick<ProjectData, 'config' | 'guests' | 'checklistState'>,
  repair: Change,
  done: readonly string[] | null,
  /** What was read since: which disk went out with the repair. */
  servers: ProjectData['servers'] = {},
):
  | (Pick<ProjectData, 'guests' | 'checklistState'> & { config: ProjectConfig; change: Change })
  | null {
  const { paused } = repair;
  if (!paused) return null;
  const { change, config, guests, ticks } = paused;
  const fit = fitOf({ id: '', at: '', by: '', name: '', base: change.before, config }, now.config);
  const mine =
    fit.config && fit.clashes.length > 0 ? withPrepared(fit.config, fit.clashes) : fit.config;
  const { updatedAt, name } = now.config.meta;
  const target = mine ? { ...mine, network: { ...mine.network, switch: withDrawn(mine.network.switch, config.network.switch) } } : config; // prettier-ignore
  const host =
    repair.repair?.kind === 'server'
      ? allNodes(change.before).find((n) => n.index === repair.repair!.node)?.hostname
      : undefined;
  const replaced = host && (done === null || isGone(host, done)) ? host : undefined;
  const had: Guest[] = change.guests ?? now.guests;
  return {
    config: { ...target, meta: { ...target.meta, name, updatedAt } },
    guests: mergeValues(had, guests, now.guests).value,
    checklistState: { ...now.checklistState, ...ticksAfter(ticks, replaced) },
    change: {
      ...change,
      ...(change.disksWere &&
        repair.repair &&
        disksAfter(change, repair, servers[String(repair.repair.node)])),
      before: structuredClone(now.config),
      ...(change.guests && { guests: structuredClone(now.guests) }),
    },
  };
}

const seen = new WeakMap<ProjectConfig, boolean>();
/** A repair changes nothing of the design by itself; what is different was put into it. */
export function repairEdited(change: Change | undefined, config: ProjectConfig): boolean {
  if (!change?.repair) return false;
  const known = seen.get(config);
  if (known !== undefined) return known;
  const plain = (c: ProjectConfig) =>
    JSON.stringify({ ...c, meta: null, report: null, order: null });
  const is = plain(change.before) !== plain(config);
  seen.set(config, is);
  return is;
}
