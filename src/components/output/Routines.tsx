import { CalendarCheck, CalendarClock, ChevronRight } from 'lucide-react';
import { useId, useState } from 'react';
import type { PlanStep } from '../../engine/deploymentPlan.ts';
import { useDateLocale, useT } from '../../i18n/index.ts';
import { localDay, routinesOf, type Routine } from '../../lib/routines.ts';
import { useProject } from '../../store/projectStore.ts';
import { Button } from '../ui/Button.tsx';
import { inputClass } from '../ui/Field.tsx';
import { FormSection } from '../ui/FormSection.tsx';
import { InlineCode } from '../ui/InlineCode.tsx';
import { StepBody } from './PlanSteps.tsx';

/** What comes round again: what is due first, each with its last and next day. */
export function Routines({ steps }: { steps: PlanStep[] }) {
  const t = useT().output.view.routines;
  const done = useProject((s) => s.routinesDone);
  const list = routinesOf(steps, done, localDay());
  if (list.length === 0) return null;
  return (
    <FormSection id="plan-routines" title={t.title} description={t.text}>
      <ul className="flex flex-col divide-y divide-slate-200 dark:divide-slate-800">
        {list.map((r) => (
          <Row key={r.step.key} routine={r} />
        ))}
      </ul>
    </FormSection>
  );
}

function Row({ routine: { step, last, due, state } }: { routine: Routine }) {
  const v = useT().output.view;
  const t = v.routines;
  const dates = useDateLocale();
  const record = useProject((s) => s.recordRoutine);
  const id = useId();
  const today = localDay();
  const [other, setOther] = useState('');
  const show = (day: string) =>
    new Date(`${day}T00:00:00Z`).toLocaleDateString(dates, { timeZone: 'UTC' });
  const urgent = state === 'overdue' || state === 'today';
  const Icon = state === 'later' ? CalendarCheck : CalendarClock;
  return (
    <li data-plan-step={step.key} className="flex flex-col gap-2 py-3">
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <div className="flex min-w-0 flex-1 basis-64 items-start gap-3">
          <Icon
            aria-hidden
            className={`mt-0.5 h-5 w-5 shrink-0 ${state === 'later' ? 'text-emerald-600 dark:text-emerald-400' : urgent ? 'text-amber-600 dark:text-amber-400' : 'text-slate-500 dark:text-slate-400'}`}
          />
          <div className="min-w-0">
            <h3 className="text-sm font-medium">{step.title}</h3>
            <p className="text-xs text-slate-600 dark:text-slate-400">
              {v.every[step.every!]} · {last ? t.last(show(last)) : t.never}
              {due && (
                <>
                  {' · '}
                  <span
                    className={urgent ? 'font-semibold text-amber-800 dark:text-amber-300' : ''}
                  >
                    {state === 'overdue'
                      ? t.overdue(show(due))
                      : state === 'today'
                        ? t.today
                        : t.due(show(due))}
                  </span>
                </>
              )}
            </p>
          </div>
        </div>
        <Button
          variant={urgent ? 'primary' : 'secondary'}
          disabled={last === today}
          onClick={() => record(step.key, today)}
        >
          {last === today ? t.isDone : t.doneToday}
          <span className="sr-only">: {step.title}</span>
        </Button>
      </div>
      <details className="group/how pl-8 print:hidden">
        <summary className="inline-flex cursor-pointer list-none items-center gap-1 rounded text-xs font-medium text-accent-700 focus-visible:outline-2 focus-visible:outline-accent-500 dark:text-accent-400">
          <ChevronRight
            aria-hidden
            className="h-3.5 w-3.5 transition-transform group-open/how:rotate-90"
          />
          {t.how}
          <span className="sr-only">: {step.title}</span>
        </summary>
        <div className="mt-2 flex flex-col gap-3">
          <p className="text-sm text-slate-600 dark:text-slate-400">
            <InlineCode text={step.detail} />
          </p>
          <StepBody step={step} />
          <form
            className="flex flex-wrap items-end gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              if (other && other <= today) {
                record(step.key, other);
                setOther('');
              }
            }}
          >
            <div className="flex flex-col gap-1">
              <label htmlFor={id} className="text-sm">
                {t.otherDay}
              </label>
              <input
                id={id}
                type="date"
                max={today}
                value={other}
                onChange={(e) => setOther(e.target.value)}
                className={`${inputClass} w-44!`}
              />
            </div>
            <Button type="submit" disabled={!other || other > today}>
              {t.save}
            </Button>
            {last && (
              <Button variant="ghost" onClick={() => record(step.key, null)}>
                {t.clear}
              </Button>
            )}
          </form>
        </div>
      </details>
    </li>
  );
}
