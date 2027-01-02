// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { keyLabel } from '../../engine/whatChanged.ts';
import { useDateLocale, useT } from '../../i18n/index.ts';
import { eventDay, type HomeEvent } from '../../lib/projectHome.ts';
import { localDay } from '../../lib/routines.ts';

const muted = 'text-slate-600 dark:text-slate-400';
/** Settings named in one line. */
const NAMED = 3;

/** What happened, a line each: the day, what it was, and who. */
export function EventList({
  list,
  stepTitle,
}: {
  list: readonly { event: HomeEvent; project?: { id: string; name: string } }[];
  /** What a step of the plan is called, in a project by its ID. */
  stepTitle: (key: string, project?: string) => string;
}) {
  const t = useT();
  const e = t.home.events;
  const w = t.projects.whatChanged;
  const dates = useDateLocale();
  const today = localDay();
  const yesterday = localDay(new Date(new Date().setDate(new Date().getDate() - 1)));
  const day = (at: string) => {
    const d = eventDay(at);
    return d === today
      ? e.today
      : d === yesterday
        ? e.yesterday
        : new Date(`${d}T12:00:00`).toLocaleDateString(dates, { dateStyle: 'medium' });
  };
  const text = (x: HomeEvent, project?: string): string => {
    switch (x.kind) {
      case 'created':
        return e.created;
      case 'deployed':
        return e.deployed;
      case 'handedOver':
        return e.handedOver;
      case 'approved':
        return e.approved;
      case 'changeBegun':
        return e.changeBegun(x.name);
      case 'changeDone':
        return (x.half ? e.changeHalf : e.changeDone)(x.name);
      case 'serverBack':
        return e.serverBack(
          x.name,
          new Date(x.at).toLocaleTimeString(dates, { timeStyle: 'short' }),
        );
      case 'serverFailed':
        return e.serverFailed(
          x.name,
          new Date(x.from).toLocaleTimeString(dates, { timeStyle: 'short' }),
          new Date(x.at).toLocaleTimeString(dates, { timeStyle: 'short' }),
        );
      case 'changeWaits':
        return e.changeWaits(x.name);
      case 'changeLeft':
        return e.changeLeft(x.name, x.steps);
      case 'task':
        return e.task(x.title, x.ok);
      case 'restore':
        return e.restore(x.name, x.ok);
      case 'test':
        return e.test(stepTitle(x.step, project), x.ok);
      case 'edited': {
        const names = [...new Set(x.keys.map((k) => keyLabel(k, t)))];
        const rest = names.length - NAMED;
        return e.edited(names.slice(0, NAMED).join(', ') + (rest > 0 ? ` ${w.more(rest)}` : ''));
      }
    }
  };
  return (
    <ul className="flex flex-col gap-2 text-sm">
      {list.map(({ event, project }, i) => (
        <li key={i} className="flex gap-x-4 max-sm:flex-col">
          <span className={`w-28 shrink-0 ${muted}`}>{day(event.at)}</span>
          <span className="min-w-0 wrap-anywhere">
            {project && <span className="font-medium">{project.name}: </span>}
            {text(event, project?.id)}
            {event.who && <span className={muted}> · {e.by(event.who)}</span>}
          </span>
        </li>
      ))}
    </ul>
  );
}
