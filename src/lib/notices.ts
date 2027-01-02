// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import type { PublishedVersion } from './versionTypes.ts';
import type { BackupProblem, BackupResult } from './backupTypes.ts';
import { LINE_HELP } from '../engine/lineHelp.ts';
import type { CheckLine } from '../engine/verifyServers.ts';
import type { ActivityItem, ReadErrorKind, ServiceServer, Unsent } from './serviceTypes.ts';

/**
 * What needs somebody and does not go away by itself: the bell says it until it is put right or
 * marked as read. What has only ended is minor and needs no more than a look. Pure.
 */
export interface Notice {
  /** Without a time: the same trouble of the next night is not news again. */
  id: string;
  /** `update`: the script on a server; `version`: StrataProx itself. */
  kind: 'outdated' | 'update' | 'unread' | 'unsent' | 'backup' | 'version' | 'today';
  /** A server, or where a message should have gone. */
  name: string;
  at?: string;
  /** Why StrataProx itself was not backed up. */
  problem?: BackupProblem;
  /** Why a server was not read. */
  error?: ReadErrorKind;
  server?: string;
  /** Not of the cluster: it is in another list. */
  device?: true;
}

/**
 * What the last read found wrong in the open project, as one: the page “Today” has each of them. The
 * same matters are the same notice, whatever their texts count.
 */
export function troubleNotice(lines: readonly CheckLine[], project: string, at: string): Notice[] {
  const urgent = lines.filter((l) => l.state === 'fail' && l.help && LINE_HELP[l.help] !== 'week');
  if (urgent.length === 0) return [];
  const id = urgent
    .map((l) => `${l.help}@${l.host ?? l.key ?? ''}`)
    .sort()
    .join('+');
  return [{ id: `n:today:${project}:${id}`, kind: 'today', name: urgent.map((l) => l.brief?.text ?? l.text.replace(/ `[^`]+`$/, '')).join('\n'), at }]; // prettier-ignore
}

export function noticesOf(
  servers: readonly ServiceServer[],
  unsent: readonly Unsent[] = [],
  backup: BackupResult | null = null,
  newer: PublishedVersion | null = null,
  /** The connection that goes through the server that is out for maintenance: it cannot answer. */
  away = '',
): Notice[] {
  return [
    ...(backup?.problem
      ? [{ id: `n:backup:${backup.problem}`, kind: 'backup' as const, name: '', at: backup.at, problem: backup.problem }] // prettier-ignore
      : []),
    ...servers.flatMap((s): Notice[] => {
      const of = {
        ...{ name: s.last?.name || s.address, server: s.id },
        ...((s.machine || s.nas || s.firewall) && { device: true as const }),
      };
      // An old collector is why a read fails as well: one thing to do, said once.
      if (s.outdated) return [{ id: `n:outdated:${s.id}`, kind: 'outdated', ...of }];
      if (s.error && s.id !== away)
        return [{ id: `n:unread:${s.id}:${s.error.kind}`, kind: 'unread', ...of, error: s.error.kind, at: s.error.at }]; // prettier-ignore
      return s.script === 'update' ? [{ id: `n:update:${s.id}`, kind: 'update', ...of }] : [];
    }),
    // Each version is news once.
    ...(newer ? [{ id: `n:version:${newer.id}`, kind: 'version' as const, name: newer.title, at: newer.at }] : []), // prettier-ignore
    ...unsent.map(({ id, name, at }): Notice => ({ id: `n:unsent:${id}`, kind: 'unsent', name, at })), // prettier-ignore
  ];
}

export interface ReadMarks {
  /** What ended before it has been seen. */
  seen: string;
  /** What was marked as read on its own. */
  read: ReadonlySet<string>;
}

export interface News {
  /** Needs somebody: questions, notices and what failed, as far as they are not read. */
  major: string[];
  /** Ended well since somebody looked. */
  minor: string[];
}

/** Whether something that has ended is news. */
export const isNew = (i: ActivityItem, { seen, read }: ReadMarks): boolean =>
  i.end !== undefined && i.end > seen && !read.has(i.id);

export function newsOf(
  { waiting, finished }: { waiting: readonly ActivityItem[]; finished: readonly ActivityItem[] },
  notices: readonly Notice[],
  marks: ReadMarks,
): News {
  const told = new Set(notices.map((n) => n.server));
  // The same went well since: nobody has to do anything about it any more.
  const solved = (i: ActivityItem) => i.state === 'failed' && (readSince(i) || stepSince(i));
  /** The round went on with another step that went through, so somebody has seen to it. */
  const stepSince = (i: ActivityItem) =>
    i.kind === 'round' &&
    finished.some((x) => x.kind === 'round' && x.state === 'done' && x.project === i.project && x.round === i.round && (x.end ?? '') > (i.end ?? '')); // prettier-ignore
  const readSince = (i: ActivityItem) =>
    (i.kind === 'read' || i.kind === 'readOnce') &&
    finished.some((x) => x.state === 'done' && x.kind === i.kind && (x.end ?? '') > (i.end ?? '') && (i.server ? x.server === i.server : x.project === i.project)); // prettier-ignore
  const news = finished.filter((i) => isNew(i, marks) && !solved(i));
  return {
    major: [
      // A question stays until it is answered: something stands still because of it.
      ...waiting.map((i) => i.id),
      ...notices.filter((n) => !marks.read.has(n.id)).map((n) => n.id),
      // A read that failed is a notice already.
      ...news
        .filter((i) => i.state === 'failed' && !(i.kind === 'read' && told.has(i.server)))
        .map((i) => i.id),
    ],
    minor: news.filter((i) => i.state === 'done').map((i) => i.id),
  };
}

/** Which marks are still about something; what is put right and comes back is news again. */
export const stillRead = (
  read: ReadonlySet<string>,
  items: readonly { id: string }[],
  /** All there are, of other projects too; null = not known at the moment. */
  notices: readonly Notice[] | null,
): string[] => {
  const there = new Set([...items, ...(notices ?? [])].map((x) => x.id));
  return [...read].filter((id) => there.has(id) || (notices === null && id.startsWith('n:')));
};
