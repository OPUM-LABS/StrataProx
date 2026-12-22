import { CalendarPlus, Plus } from 'lucide-react';
import { useState } from 'react';
import { fileSlug } from '../../engine/markdownExport.ts';
import { useDeploymentPlan } from '../../engine/useDeploymentPlan.ts';
import { useT } from '../../i18n/index.ts';
import { calendarFile } from '../../lib/calendarFile.ts';
import { downloadText } from '../../lib/download.ts';
import { localDay, type Routine } from '../../lib/routines.ts';
import { hasService } from '../../lib/service.ts';
import { useProject } from '../../store/projectStore.ts';
import { Button } from '../ui/Button.tsx';
import { FormSection } from '../ui/FormSection.tsx';
import { TaskEditor } from './TaskEditor.tsx';
import { TaskList } from './TaskList.tsx';

/** All tasks that are not due, with those switched off and over; new ones and the calendar. */
export function Tasks({ routines, rest }: { routines: Routine[]; rest: Routine[] }) {
  const t = useT().output;
  const o = t.operation;
  const { name, createdAt } = useProject((s) => s.config.meta);
  const adjust = useProject((s) => s.adjustTask);
  const remove = useProject((s) => s.deleteTask);
  const { switchedOff } = useDeploymentPlan();
  const [adding, setAdding] = useState(false);
  const open = rest.filter((r) => r.state !== 'done');
  const over = rest.filter((r) => r.state === 'done');
  const calendar = () =>
    downloadText(
      `${fileSlug(name)}-${o.calendarName}.ics`,
      calendarFile(
        routines.filter((r) => r.state !== 'done'),
        {
          ...{ project: name, of: createdAt, today: localDay(), now: new Date() },
          text: (who) =>
            [who && o.task.responsible(who), o.calendarText].filter(Boolean).join('\n'),
        },
      ),
      'text/calendar',
    );
  return (
    <FormSection
      id="plan-routines"
      title={t.view.routines.title}
      description={hasService ? t.view.routines.textService : t.view.routines.text}
    >
      <div className="flex flex-wrap gap-2">
        {!adding && (
          <Button icon={<Plus className="h-4 w-4" aria-hidden />} onClick={() => setAdding(true)}>
            {o.task.add}
          </Button>
        )}
        <Button icon={<CalendarPlus className="h-4 w-4" aria-hidden />} onClick={calendar}>
          {o.calendar}
        </Button>
      </div>
      <p className="text-xs text-slate-600 dark:text-slate-400">{o.calendarHint}</p>
      {adding && <TaskEditor onClose={() => setAdding(false)} />}
      {open.length > 0 && <TaskList routines={open} />}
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
