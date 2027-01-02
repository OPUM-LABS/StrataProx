// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { useReallyDone } from './useReallyDone.ts';
import { useDraft } from '../../store/useDraft.ts';
import { useShown } from '../../store/asItRuns.ts';
import {
  CalendarCheck,
  CalendarClock,
  Check,
  ChevronRight,
  Pencil,
  TriangleAlert,
  Undo2,
} from 'lucide-react';
import { useState } from 'react';
import { isProvable } from '../../engine/readTasks.ts';
import { useDateLocale, useLocale, useT } from '../../i18n/index.ts';
import { toHash } from '../../lib/hashNav.ts';
import { recordedBy, rememberRecordedBy, signedInAs } from '../../lib/recordedBy.ts';
import { localDay, type Routine } from '../../lib/routines.ts';
import { entryTexts } from '../../lib/taskLog.ts';
import { derive } from '../../model/derive.ts';
import type { TaskLog } from '../../model/schema.ts';
import { useProject } from '../../store/projectStore.ts';
import { StepBody } from '../output/PlanSteps.tsx';
import { Button } from '../ui/Button.tsx';
import { Field, inputClass } from '../ui/Field.tsx';
import { StepText } from '../ui/StepText.tsx';
import { Segmented } from '../ui/Segmented.tsx';
import { TaskEditor } from './TaskEditor.tsx';

const SUMMARY =
  'inline-flex cursor-pointer list-none items-center gap-1 rounded text-xs font-medium text-accent-700 focus-visible:outline-2 focus-visible:outline-accent-500 dark:text-accent-400';

/** Tasks with their last and next day; each can be recorded, looked up and changed. */
export function TaskList({ routines }: { routines: Routine[] }) {
  return (
    <ul className="flex flex-col divide-y divide-slate-200 dark:divide-slate-800">
      {routines.map((r) => (
        <Row key={r.step.key} routine={r} />
      ))}
    </ul>
  );
}

function Row({ routine }: { routine: Routine }) {
  const { step, every, last, due, state, entry } = routine;
  const v = useT().output.view;
  const { guided } = useT();
  const usesPbs = derive(useShown(true).config).usesPbs;
  const o = useT().output.operation;
  const dates = useDateLocale();
  const locale = useLocale();
  const record = useProject((s) => s.recordRoutine);
  const reallyDone = useReallyDone();
  const [editing, setEditing] = useState(false);
  /** Recorded here just now, for another day. */
  const [saved, setSaved] = useState<string | null>(null);
  const today = localDay();
  const show = (day: string) =>
    new Date(`${day}T00:00:00Z`).toLocaleDateString(dates, {
      dateStyle: 'medium',
      timeZone: 'UTC',
    });
  const urgent = state === 'overdue' || state === 'today' || state === 'problem';
  const Icon =
    state === 'problem' ? TriangleAlert : state === 'later' ? CalendarCheck : CalendarClock;
  const color =
    state === 'problem'
      ? 'text-red-600 dark:text-red-400'
      : state === 'later'
        ? 'text-emerald-600 dark:text-emerald-400'
        : urgent
          ? 'text-amber-600 dark:text-amber-400'
          : 'text-slate-500 dark:text-slate-400';
  const doneToday = last === today && state !== 'problem';
  const me = signedInAs();
  /** Only what one has recorded oneself; without a login all of it. */
  const mayUndo = useProject((s) => !me || (s.taskLog ?? []).some((e) => e.task === step.key && e.day === today && (!e.who || e.who === me))); // prettier-ignore
  const doneBy = entry && entryTexts(entry, locale).who;
  const facts = [
    every ? v.every[every] : o.task.once,
    state === 'waits' ? o.task.firstGuest : last ? (entry?.by === 'read' && step.id === 'operate.updates' ? o.task.noneWaited(show(last)) : doneBy ? o.task.lastBy(show(last), doneBy) : v.routines.last(show(last))) : due ? null : v.routines.never, // prettier-ignore
  ].filter(Boolean);

  return (
    <li data-plan-step={step.key} className="flex flex-col gap-2 py-3">
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <div className="flex min-w-0 flex-1 basis-64 items-start gap-3">
          <Icon aria-hidden className={`mt-0.5 h-5 w-5 shrink-0 ${color}`} />
          <div className="min-w-0">
            <h3 className="text-sm font-medium wrap-anywhere">
              {step.title}
              {step.own && (
                <span className="ml-2 rounded bg-slate-500/10 px-1.5 py-0.5 text-xs font-normal text-slate-700 dark:text-slate-300">
                  {o.task.own}
                </span>
              )}
            </h3>
            <p className="text-xs text-slate-600 dark:text-slate-400">
              {facts.join(' · ')}
              {due && state !== 'problem' && (
                <>
                  {' · '}
                  <span
                    className={
                      state === 'overdue' || state === 'today'
                        ? 'font-semibold text-amber-800 dark:text-amber-300'
                        : ''
                    }
                  >
                    {state === 'overdue'
                      ? v.routines.overdue(show(due))
                      : state === 'today'
                        ? v.routines.today
                        : last
                          ? v.routines.due(show(due))
                          : o.task.first(show(due))}
                  </span>
                </>
              )}
              {step.who && ` · ${o.task.responsible(step.who)}`}
            </p>
            {state === 'problem' && entry && (
              <p className="mt-1 text-sm wrap-anywhere whitespace-pre-line text-red-700 dark:text-red-400">
                {o.task.wentWrong(show(entry.day))} {entry.note}
              </p>
            )}
            {step.note && (
              <p className="mt-1 text-sm wrap-anywhere whitespace-pre-line">{step.note}</p>
            )}
          </div>
        </div>
        {doneToday ? (
          <div className="flex items-center gap-2">
            <span className="flex items-center gap-1.5 text-sm font-medium text-emerald-700 dark:text-emerald-400">
              <Check aria-hidden className="h-4 w-4" />
              {v.routines.isDone}
            </span>
            {/* Pressed by accident: back to what was recorded before. */}
            {mayUndo && (
              <Button
                icon={<Undo2 aria-hidden className="h-4 w-4" />}
                title={entry?.by === 'read' ? o.task.undoRead : undefined}
                onClick={() => record(step.key, null, { who: signedInAs() })}
              >
                {o.task.undo}
                <span className="sr-only">: {step.title}</span>
              </Button>
            )}
          </div>
        ) : state === 'waits' ? null : (
          <Button
            variant={urgent ? 'primary' : 'secondary'}
            onClick={() => reallyDone(step.id) && record(step.key, today, { title: step.title, who: signedInAs() })} // prettier-ignore
          >
            {v.routines.doneToday}
            <span className="sr-only">: {step.title}</span>
          </Button>
        )}
      </div>
      <div className="flex flex-wrap items-center gap-x-5 gap-y-2 pl-8 print:hidden">
        <Fold label={o.task.how} title={step.title}>
          {step.detail && (
            <StepText text={step.detail} className="text-sm text-slate-600 dark:text-slate-400" />
          )}
          {(step.id === 'operate.updates' || step.id === 'operate.restore-test') && (
            <a
              href={toHash({ view: step.id === 'operate.updates' ? 'updates' : 'restore-test' })}
              className="w-fit text-sm font-medium text-accent-700 underline underline-offset-2 dark:text-accent-400"
            >
              {step.id === 'operate.updates' ? guided.updates.start : guided.restore.start}
            </a>
          )}
          <StepBody step={step} />
          {/* The jobs of another product are not read. */}
          {isProvable(step.id) &&
            step.id !== 'operate.firewall-on' &&
            (usesPbs || step.id !== 'operate.backup-check') && (
              <p className="text-sm">
                {step.byHand ? o.byHandText : o.proofText(o.proof[step.id])}
              </p>
            )}
          {!step.detail && !step.commands && <p className="text-sm">{o.task.nothing}</p>}
        </Fold>
        <Fold label={o.task.record} title={step.title}>
          <RecordForm routine={routine} onSaved={(day) => setSaved(day === today ? null : day)} />
        </Fold>
        <button type="button" onClick={() => setEditing(true)} className={`${SUMMARY} w-fit`}>
          <Pencil aria-hidden className="h-3.5 w-3.5" />
          {o.task.change}
          <span className="sr-only">: {step.title}</span>
        </button>
        {saved && (
          <p role="status" className="flex basis-full flex-wrap items-center gap-2 text-sm">
            {o.task.recorded(show(saved))}
            <Button
              icon={<Undo2 aria-hidden className="h-4 w-4" />}
              onClick={() => {
                record(step.key, null, { who: recordedBy() });
                setSaved(null);
              }}
            >
              {o.task.undo}
              <span className="sr-only">: {step.title}</span>
            </Button>
          </p>
        )}
        {editing && <TaskEditor step={step} onClose={() => setEditing(false)} />}
      </div>
    </li>
  );
}

function Fold({
  label,
  title,
  children,
}: {
  label: string;
  /** Of the task, for screen readers. */
  title: string;
  children: React.ReactNode;
}) {
  return (
    <details className="group/fold open:basis-full">
      <summary className={SUMMARY}>
        <ChevronRight
          aria-hidden
          className="h-3.5 w-3.5 transition-transform group-open/fold:rotate-90"
        />
        {label}
        <span className="sr-only">: {title}</span>
      </summary>
      <div className="mt-2 flex flex-col gap-3">{children}</div>
    </details>
  );
}

/** Done on another day, by someone, or with something that went wrong. */
function RecordForm({
  routine: { step, last },
  onSaved,
}: {
  routine: Routine;
  onSaved: (day: string) => void;
}) {
  const t = useT().output.operation.task;
  const clear = useT().output.view.routines.clear;
  const record = useProject((s) => s.recordRoutine);
  const reallyDone = useReallyDone();
  const today = localDay();
  const [day, setDay] = useState(today);
  const [who, setWho] = useState(recordedBy);
  const [result, setResult] = useState<TaskLog['result']>('ok');
  const [note, setNote, saved] = useDraft(`task ${step.key}`);
  const possible = day !== '' && day <= today && (result === 'ok' || note.trim() !== '');
  return (
    <form
      className="flex flex-col gap-3 bg-white dark:bg-slate-900 rounded-md border border-slate-200 p-3 dark:border-slate-800"
      onSubmit={(e) => {
        e.preventDefault();
        if (!possible || (result === 'ok' && !reallyDone(step.id))) return;
        rememberRecordedBy(who.trim());
        record(step.key, day, { title: step.title, who: who.trim(), result, note: note.trim() });
        onSaved(day);
        saved();
        setResult('ok');
        const fold = e.currentTarget.closest('details');
        if (fold) fold.open = false;
      }}
    >
      <div className="flex flex-wrap items-end gap-3">
        <Field label={t.day}>
          {(id) => (
            <input
              id={id}
              type="date"
              max={today}
              value={day}
              onChange={(e) => setDay(e.target.value)}
              className={`${inputClass} w-44!`}
            />
          )}
        </Field>
        <Field label={t.by}>
          {(id) => (
            <input
              id={id}
              value={who}
              maxLength={80}
              onChange={(e) => setWho(e.target.value)}
              className={`${inputClass} w-52!`}
            />
          )}
        </Field>
        <Segmented
          label={t.result}
          value={result}
          options={[
            { value: 'ok', label: t.results.ok },
            { value: 'problem', label: t.results.problem },
          ]}
          onChange={setResult}
        />
      </div>
      <Field label={result === 'problem' ? t.whatWrong : t.logNote}>
        {(id) => (
          <textarea
            id={id}
            rows={2}
            maxLength={4000}
            value={note}
            onChange={(e) => setNote(e.target.value)}
            className={inputClass}
          />
        )}
      </Field>
      <div className="flex flex-wrap gap-2">
        <Button type="submit" disabled={!possible}>
          {t.save}
        </Button>
        {last && (
          <Button variant="ghost" onClick={() => record(step.key, null)}>
            {clear}
          </Button>
        )}
      </div>
    </form>
  );
}
