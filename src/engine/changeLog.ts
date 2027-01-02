// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { putBack } from './putBack.ts';
import { TEXT_DATES } from '../i18n/dates.ts';
import { MESSAGES } from '../i18n/messages.ts';
import type { Locale } from '../i18n/types.ts';
import {
  type OpenPointNote,
  CHANGE_AREAS,
  type Change,
  type ChangeLog,
  type ProjectConfig,
  type ProjectData,
  lastFinished,
} from '../model/schema.ts';
import { diffProjects, type ChangeItem } from './changePlan.ts';
import { allNodes } from './networkRenderer.ts';

type Area = (typeof CHANGE_AREAS)[number];

const AREA: Partial<Record<ChangeItem['kind'], Area>> = {
  hardware: 'hardware',
  osd: 'disks',
  network: 'network',
  storage: 'storage',
  qdevice: 'qdevice',
  sites: 'rooms',
  update: 'settings',
  setting: 'settings',
};

/** What a change did, for the history: names and areas, in no language. Pure. */
export function changeLog(
  target: ProjectConfig,
  change: Change,
  finishedAt: string,
  open: number,
  facts: string[] = [],
  /** The titles of the steps that were not ticked. */
  undone: string[] = [],
): ChangeLog {
  const { before, repair } = change;
  const { items } = diffProjects(before, target);
  const hosts = (kind: 'add-server' | 'remove-server') =>
    items.flatMap((i) => (i.kind === kind ? [i.host] : []));
  const added = hosts('add-server');
  const removed = hosts('remove-server');
  const upgrade = items.find((i) => i.kind === 'upgrade');
  const areas = new Set(
    items
      // The firewall follows every server that comes or goes.
      .filter((i) => i.kind !== 'update' || i.stepId !== 'security.firewall')
      .flatMap((i) => AREA[i.kind] ?? []),
  );
  const replaced = repair && allNodes(before).find((n) => n.index === repair.node)?.hostname;
  return {
    name: change.name,
    startedAt: change.startedAt,
    finishedAt,
    added,
    removed,
    ...(repair && replaced ? { replaced: { kind: repair.kind, host: replaced } } : {}),
    ...(change.failed && { failed: change.failed }),
    ...(upgrade?.kind === 'upgrade' ? { version: { from: upgrade.from, to: upgrade.to } } : {}),
    areas: CHANGE_AREAS.filter((a) => areas.has(a)),
    ...(facts.length > 0 ? { facts: facts.slice(0, 40).map((f) => f.slice(0, 300)) } : {}),
    ...(change.then ? { then: change.then } : {}),
    open,
    ...(undone.length > 0 && { steps: undone.slice(0, 200).map((x) => x.slice(0, 200)) }),
    note: '',
  };
}

/** The key under which its open point is kept. */
export const leftKey = (h: Pick<ChangeLog, 'startedAt'>): string =>
  `change:${h.startedAt}`.slice(0, 200);

/** It was finished without some of its steps, which are known by name: somebody has to see to them. */
export const isUndone = (h: Pick<ChangeLog, 'open' | 'left' | 'steps'>): boolean =>
  h.open > 0 && h.left === undefined && (h.steps?.length ?? 0) > 0;

/** What tells whether something of a change is left: the reads, and what somebody noted. */
export type LogOf = Partial<Pick<ProjectData, 'servers' | 'handover' | 'history' | 'config'>>;
/**
 * How a change that was given up, or finished without all of its steps, stands today. `back`, `out`:
 * the servers show it, which counts more than what somebody has said. `settled`: somebody said so.
 */
export type LeftStand = 'back' | 'out' | 'settled' | 'open';
export function leftStand(h: ChangeLog, p: LogOf): LeftStand {
  // Begun again for the same server and given up once more: the last one says how it stands.
  const later = h.replaced?.kind === 'osd' && p.history?.some((x) => x.left && x.replaced?.kind === 'osd' && x.replaced.host === h.replaced!.host && x.startedAt > h.startedAt); // prettier-ignore
  // The same part was replaced by a change that came to its end: nothing of this one is left (round 32).
  const since = h.left !== undefined && !!h.replaced && p.history?.some((x) => x.left === undefined && x.open === 0 && x.replaced?.kind === h.replaced!.kind && x.replaced.host === h.replaced!.host && x.startedAt > h.startedAt); // prettier-ignore
  const back = later || since ? true : putBack(h, p.servers, p.config);
  if (back !== null) return back ? 'back' : 'out';
  // No step was ticked: without a read that says otherwise nothing is left of it.
  if (h.left === 0) return 'settled';
  return p.handover?.points?.[leftKey(h)]?.settled ? 'settled' : 'open';
}
/** Nobody has to do anything about it any more. */
export const isLeftOver = (h: ChangeLog, p: LogOf): boolean => ['out', 'open'].includes(leftStand(h, p)); // prettier-ignore

/** The same in words, without its name and note. */
export function logLines(entry: ChangeLog, locale: Locale, p: LogOf = {}): string[] {
  const t = MESSAGES[locale].engine.change.log;
  const stand = leftStand(entry, p);
  const noted = p.handover?.points?.[leftKey(entry)];
  const note: Pick<OpenPointNote, 'who' | 'settled'> | undefined = stand === 'back' ? { who: noted?.who ?? '', settled: noted?.settled ?? true } : stand === 'out' ? undefined : noted; // prettier-ignore
  // What it was about stands in its name; nothing of it is said to be done.
  const disks = entry.disks ? [t.disks(entry.disks.out.join('; '), entry.disks.in.join('; '))] : [];
  if (entry.left !== undefined) {
    if (entry.left === 0)
      return [stand === 'out' ? t.leftOut(entry.replaced!.host) : t.left(0, true), ...disks];
    const what = `${t.left(entry.left, note?.settled !== undefined)}${entry.steps?.length ? `: ${entry.steps.join('; ')}` : ''}`; // prettier-ignore
    if (!note?.settled) return [what, ...disks];
    const day = typeof note.settled === 'string' ? new Intl.DateTimeFormat(TEXT_DATES[locale], { dateStyle: 'medium' }).format(new Date(note.settled)) : ''; // prettier-ignore
    return [what, ...disks, t.settled(note.who, day)];
  }
  const time = (at: string) => new Intl.DateTimeFormat(TEXT_DATES[locale], { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(at)); // prettier-ignore
  return [
    ...(entry.added.length ? [t.added(entry.added.join(', '))] : []),
    ...(entry.removed.length ? [t.removed(entry.removed.join(', '))] : []),
    ...(entry.replaced ? [t.replaced(entry.replaced.kind, entry.replaced.host)] : []),
    ...(entry.failed ? [t.failed(time(entry.failed.from), time(entry.failed.until))] : []),
    ...disks,
    ...(entry.version ? [t.version(entry.version.from, entry.version.to)] : []),
    ...(entry.facts ?? []),
    ...(entry.areas.length && !entry.facts
      ? [t.also(entry.areas.map((a) => t.areas[a]).join(', '))]
      : []),
    ...(entry.open ? [`${t.open(entry.open)}${entry.steps?.length ? `: ${entry.steps.join('; ')}` : ''}`] : []), // prettier-ignore
    ...(entry.unseen?.length ? [t.unseen(entry.unseen.join('; '))] : []),
  ];
}

/**
 * The server that still has to leave after the first half of a replacement; '' = none. While it is
 * leaving, the others have moved up in the design: its number is then one that stays (round 27).
 */
export function leavingHost(p: Pick<ProjectData, 'config' | 'history' | 'change'>): string {
  const node = lastFinished(p.history)?.then?.remove;
  const leaves = p.change !== undefined && p.config.cluster.nodeCount < p.change.before.cluster.nodeCount; // prettier-ignore
  if (node === undefined || leaves || node > p.config.cluster.nodeCount) return '';
  return allNodes(p.config).find((n) => n.index === node)?.hostname ?? '';
}
