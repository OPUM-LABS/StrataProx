// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { MESSAGES } from '../i18n/messages.ts';
import type { Locale } from '../i18n/types.ts';
import { MAX_TASK_LOG, type ProjectData, type TaskLog } from '../model/schema.ts';
import { APP_NAME } from './appInfo.ts';
import { newestEntries } from './routines.ts';

/** The log of the Operation page: what a project says after an entry came or went. Pure. */

export const without = <T>(record: Readonly<Record<string, T>> | undefined, key: string) =>
  Object.fromEntries(Object.entries(record ?? {}).filter(([k]) => k !== key));

/** The project with `taskLog`, in which an entry of `task` changed: its day and tick follow. */
export function withLog(
  p: Pick<ProjectData, 'routinesDone' | 'checklistState'>,
  task: string,
  taskLog: TaskLog[],
) {
  const kept = taskLog.slice(-MAX_TASK_LOG);
  const last = newestEntries(kept).get(task)?.day;
  const routinesDone = without(p.routinesDone, task);
  if (last) routinesDone[task] = last;
  return {
    taskLog: kept,
    routinesDone,
    checklistState: { ...p.checklistState, [task]: last !== undefined },
  };
}

/** How an entry reads: one that a read of the servers made says so in the reader's language. */
export function entryTexts(
  e: TaskLog,
  locale: Locale,
): { title: string; who: string; note: string } {
  if (e.by !== 'read') return { title: e.title || e.task, who: e.who, note: e.note };
  const M = MESSAGES[locale];
  const known = (M.engine.checklist as unknown as Record<string, { title?: unknown }>)[e.task]
    ?.title;
  // A read shows that nothing waits, not that somebody has installed something.
  if (e.task === 'operate.updates') return { title: M.output.operation.log.noUpdates, who: APP_NAME, note: M.output.operation.log.noUpdatesNote }; // prettier-ignore
  return {
    title: typeof known === 'string' ? known : e.task,
    who: APP_NAME,
    note: M.output.operation.log.byRead,
  };
}
