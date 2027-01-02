// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { CalendarPlus, Plus } from 'lucide-react';
import { useState } from 'react';
import { fileSlug } from '../../engine/markdownExport.ts';
import { useDeploymentPlan } from '../../engine/useDeploymentPlan.ts';
import { useDateLocale, useT } from '../../i18n/index.ts';
import { calendarFile } from '../../lib/calendarFile.ts';
import { showDay } from '../../lib/days.ts';
import { downloadText } from '../../lib/download.ts';
import { toHash } from '../../lib/hashNav.ts';
import { localDay, type Routine } from '../../lib/routines.ts';
import { hasService } from '../../lib/service.ts';
import { useProject } from '../../store/projectStore.ts';
import { Button } from '../ui/Button.tsx';
import { FormSection } from '../ui/FormSection.tsx';
import { Info } from '../ui/Info.tsx';
import { isAgreed } from '../../lib/agreed.ts';
import { AgreedList } from './AgreedList.tsx';
import { TaskEditor } from './TaskEditor.tsx';
import { TaskList } from './TaskList.tsx';

/** All tasks, with those switched off and over; new ones and the calendar. */
export function Tasks({
  routines,
  rest,
  risks,
}: {
  routines: Routine[];
  rest: Routine[];
  /** Accepted risks to look at again. */
  risks: Routine[];
}) {
  const { output: t, health } = useT();
  const dates = useDateLocale();
  const later = risks.filter((r) => r.state === 'later' && !isAgreed(r));
  const agreed = risks.filter(isAgreed);
  const o = t.operation;
  const { name, createdAt } = useProject((s) => s.config.meta);
  const adjust = useProject((s) => s.adjustTask);
  const remove = useProject((s) => s.deleteTask);
  const { switchedOff } = useDeploymentPlan();
  const [adding, setAdding] = useState(false);
  // What is recorded here stays where it is, with its “Undo” under the mouse, until the page is left.
  const [order] = useState(() => rest.flatMap((r) => (r.state === 'done' ? [] : [r.step.key])));
  const at = (r: Routine) => (order.indexOf(r.step.key) + order.length + 1) % (order.length + 1);
  const isOver = (r: Routine) => r.state === 'done' && !order.includes(r.step.key);
  const open = rest.filter((r) => !isOver(r)).sort((a, b) => at(a) - at(b));
  const over = rest.filter(isOver);
  const calendar = () =>
    downloadText(
      `${fileSlug(name)}-${o.calendarName}.ics`,
      calendarFile([...routines.filter((r) => r.state !== 'done'), ...risks], {
        ...{ project: name, of: createdAt, today: localDay(), now: new Date() },
        text: (who) => [who && o.task.responsible(who), o.calendarText].filter(Boolean).join('\n'),
      }),
      'text/calendar',
    );
  return (
    <FormSection
      id="plan-routines"
      title={t.view.routines.title}
      description={hasService ? t.view.routines.textService : t.view.routines.text}
    >
      <div className="flex flex-wrap items-center gap-2">
        <Button icon={<Plus className="h-4 w-4" aria-hidden />} onClick={() => setAdding(true)}>
          {o.task.add}
        </Button>
        <Button icon={<CalendarPlus className="h-4 w-4" aria-hidden />} onClick={calendar}>
          {o.calendar}
        </Button>
        <Info of={o.calendar}>{o.calendarHint}</Info>
      </div>
      {adding && <TaskEditor onClose={() => setAdding(false)} />}
      {open.length > 0 && <TaskList routines={open} />}
      {later.length > 0 && (
        <div className="text-sm">
          <h3 className="font-semibold">{health.review.later}</h3>
          <ul className="mt-1 flex flex-col divide-y divide-slate-200 dark:divide-slate-800">
            {later.map(({ step, due }) => (
              <li key={step.key} className="flex flex-wrap justify-between gap-x-4 py-1.5">
                <span className="min-w-0 wrap-anywhere">{step.title}</span>
                <span className="text-slate-600 dark:text-slate-400">
                  {[showDay(due!, dates), step.who].filter(Boolean).join(' · ')}
                </span>
              </li>
            ))}
          </ul>
          <a
            href={toHash({ view: 'health' })}
            className="font-medium text-accent-700 underline underline-offset-2 dark:text-accent-400"
          >
            {health.review.link}
          </a>
        </div>
      )}
      {agreed.length > 0 && <AgreedList of={agreed} title={o.agreed.later} />}
      {(switchedOff.length > 0 || over.length > 0) && (
        <details className="text-sm">
          <summary className="cursor-pointer font-medium">
            {o.task.offTitle(switchedOff.length + over.length)}
          </summary>
          <ul className="mt-2 flex flex-col divide-y divide-slate-200 dark:divide-slate-800">
            {switchedOff.map((s) => (
              <li
                key={s.key}
                className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 py-2"
              >
                <span className="min-w-0 wrap-anywhere text-slate-600 dark:text-slate-400">
                  {s.title}
                </span>
                <Button onClick={() => adjust(s.id, { off: false })}>
                  {o.task.switchOn}
                  <span className="sr-only">: {s.title}</span>
                </Button>
              </li>
            ))}
            {over.map(({ step }) => (
              <li
                key={step.key}
                className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 py-2"
              >
                <span className="min-w-0 wrap-anywhere text-slate-600 dark:text-slate-400">
                  {step.title} · {t.view.routines.isDone}
                </span>
                <Button
                  variant="ghost"
                  onClick={() =>
                    window.confirm(o.task.deleteConfirm(step.title)) && remove(step.id)
                  }
                >
                  {o.task.delete}
                  <span className="sr-only">: {step.title}</span>
                </Button>
              </li>
            ))}
          </ul>
        </details>
      )}
    </FormSection>
  );
}
