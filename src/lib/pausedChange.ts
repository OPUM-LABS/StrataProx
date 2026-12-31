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
  const plain = { ...change };
  delete plain.paused;
  return {
    change: plain,
    config: p.config,
    guests: p.guests,
    ticks: Object.fromEntries(Object.entries(p.checklistState).filter(([k]) => isOfChange(k))),
  };
};

/** Steps of it that are done already: they have changed something on the servers. */
export const doneOf = (p: PausedChange): number =>
  Object.entries(p.ticks).filter(
    ([k, v]) => v && isOfChange(k) && !/^change\.(before|after)\./.test(k),
  ).length;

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
 * unless the change is about the very same. `finished`: the repair was done, not cancelled.
 */
export function resumed(
  now: Pick<ProjectData, 'config' | 'guests' | 'checklistState'>,
  repair: Change,
  finished: boolean,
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
  const replaced =
    finished && repair.repair?.kind === 'server'
      ? allNodes(change.before).find((n) => n.index === repair.repair!.node)?.hostname
      : undefined;
  const had: Guest[] = change.guests ?? now.guests;
  return {
    config: { ...target, meta: { ...target.meta, name, updatedAt } },
    guests: mergeValues(had, guests, now.guests).value,
    checklistState: { ...now.checklistState, ...(finished ? ticksAfter(ticks, replaced) : ticks) },
    change: {
      ...change,
      before: structuredClone(now.config),
      ...(change.guests && { guests: structuredClone(now.guests) }),
    },
  };
}
