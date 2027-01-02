// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { useDraft } from '../../store/useDraft.ts';
import { useState } from 'react';
import type { PlanStep } from '../../engine/deploymentPlan.ts';
import { isProvable } from '../../engine/readTasks.ts';
import { intervalsOf, isAdjusted } from '../../engine/tasks.ts';
import { useT } from '../../i18n/index.ts';
import { localDay } from '../../lib/routines.ts';
import { INTERVALS, OwnTaskSchema, type Interval } from '../../model/schema.ts';
import { useProject } from '../../store/projectStore.ts';
import { Button } from '../ui/Button.tsx';
import { Field, inputClass } from '../ui/Field.tsx';
import { FormWindow } from '../ui/FormWindow.tsx';
import { Toggle } from '../ui/Toggle.tsx';

const FRAME = 'flex flex-col gap-3';

/** Changes a task: a predefined one in part, an own one in everything; without `step` a new one. */
export function TaskEditor({ step, onClose }: { step?: PlanStep; onClose: () => void }) {
  const t = useT().output.operation.task;
  return (
    <FormWindow title={step?.title ?? t.add} onClose={onClose}>
      {step && !step.own ? (
        <Predefined step={step} onClose={onClose} />
      ) : (
        <Own step={step} onClose={onClose} />
      )}
    </FormWindow>
  );
}

function IntervalSelect({
  id,
  value,
  options,
  once,
  onChange,
}: {
  id: string;
  value: Interval | null;
  options: readonly Interval[];
  /** Offers a single time too. */
  once?: boolean;
  onChange: (every: Interval | null) => void;
}) {
  const t = useT().output;
  return (
    <select
      id={id}
      value={value ?? ''}
      onChange={(e) => onChange((e.target.value || null) as Interval | null)}
      className={`${inputClass} w-52!`}
    >
      {once && <option value="">{t.operation.task.once}</option>}
      {options.map((o) => (
        <option key={o} value={o}>
          {t.view.every[o]}
        </option>
      ))}
    </select>
  );
}

function Predefined({ step, onClose }: { step: PlanStep; onClose: () => void }) {
  const t = useT().output.operation.task;
  const config = useProject((s) => s.config);
  const adjust = useProject((s) => s.adjustTask);
  const [every, setEvery] = useState<Interval>(step.every!);
  const [who, setWho] = useState(step.who ?? '');
  const [note, setNote] = useState(step.note ?? '');
  const [byHand, setByHand] = useState(step.byHand === true);
  return (
    <form
      className={FRAME}
      onSubmit={(e) => {
        e.preventDefault();
        adjust(step.id, {
          ...(every !== step.every ? { every } : {}),
          who: who.trim(),
          note: note.trim(),
          byHand,
        });
        onClose();
      }}
    >
      <div className="flex flex-wrap gap-3">
        <Field label={t.repeats}>
          {(id) => (
            <IntervalSelect
              id={id}
              value={every}
              options={intervalsOf(step.id)}
              onChange={(v) => v && setEvery(v)}
            />
          )}
        </Field>
        <Field label={t.who}>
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
      </div>
      <Field label={t.note} hint={t.noteHint}>
        {(id, hint) => (
          <textarea
            id={id}
            aria-describedby={hint}
            rows={2}
            maxLength={4000}
            value={note}
            onChange={(e) => setNote(e.target.value)}
            className={inputClass}
          />
        )}
      </Field>
      {isProvable(step.id) && <Toggle label={t.byHand} checked={byHand} onChange={setByHand} />}
      <div className="flex flex-wrap gap-2">
        <Button type="submit" variant="primary">
          {t.save}
        </Button>
        <Button onClick={onClose}>{t.cancel}</Button>
        {isAdjusted(config, step.id) && (
          <Button
            variant="ghost"
            onClick={() => {
              adjust(step.id, null);
              onClose();
            }}
          >
            {t.reset}
          </Button>
        )}
        <Button
          variant="danger"
          onClick={() => {
            adjust(step.id, { off: true });
            onClose();
          }}
        >
          {t.switchOff}
        </Button>
      </div>
    </form>
  );
}

function Own({ step, onClose }: { step: PlanStep | undefined; onClose: () => void }) {
  const t = useT();
  const o = t.output.operation.task;
  const save = useProject((s) => s.saveTask);
  const remove = useProject((s) => s.deleteTask);
  const of = `task ${step?.id ?? 'new'}`;
  const [title, setTitle, titleDone] = useDraft(`${of} title`, step?.title ?? '');
  const [text, setText, textDone] = useDraft(`${of} text`, step?.detail ?? '');
  const [commands, setCommands, commandsDone] = useDraft(`${of} commands`, step?.commands ?? '');
  const close = () => {
    titleDone();
    textDone();
    commandsDone();
    onClose();
  };
  const [every, setEvery] = useState<Interval | null>(step ? (step.every ?? null) : 'month');
  const [start, setStart] = useState(step ? (step.start ?? '') : localDay());
  const [who, setWho] = useState(step?.who ?? '');
  const [error, setError] = useState<string | null>(null);
  return (
    <form
      className={FRAME}
      onSubmit={(e) => {
        e.preventDefault();
        const task = { title, text: text.trim(), commands, every, start: start || null, who: who.trim() }; // prettier-ignore
        const r = OwnTaskSchema.omit({ id: true }).safeParse(task);
        if (!r.success) return setError(t.common.validationError(r.error.issues[0]?.message ?? ''));
        // Once, but on no day: it would never come up.
        if (!every && !start) return setError(o.needsDay);
        save({ ...r.data, ...(step ? { id: step.id } : {}) });
        close();
      }}
    >
      <Field label={o.title}>
        {(id) => (
          <input
            id={id}
            value={title}
            maxLength={120}
            placeholder={o.titlePlaceholder}
            onChange={(e) => {
              setTitle(e.target.value);
              setError(null);
            }}
            className={inputClass}
          />
        )}
      </Field>
      <div className="flex flex-wrap gap-3">
        <Field label={o.repeats}>
          {(id) => (
            <IntervalSelect id={id} value={every} options={INTERVALS} once onChange={setEvery} />
          )}
        </Field>
        <Field label={every ? o.firstDay : o.onDay}>
          {(id) => (
            <input
              id={id}
              type="date"
              value={start}
              onChange={(e) => {
                setStart(e.target.value);
                setError(null);
              }}
              className={`${inputClass} w-44!`}
            />
          )}
        </Field>
        <Field label={o.who}>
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
      </div>
      <Field label={o.text}>
        {(id) => (
          <textarea
            id={id}
            rows={3}
            maxLength={4000}
            value={text}
            onChange={(e) => setText(e.target.value)}
            className={inputClass}
          />
        )}
      </Field>
      <Field label={o.commands} hint={o.commandsHint}>
        {(id, hint) => (
          <textarea
            id={id}
            aria-describedby={hint}
            rows={3}
            maxLength={8000}
            spellCheck={false}
            value={commands}
            onChange={(e) => setCommands(e.target.value)}
            className={`${inputClass} font-mono text-xs`}
          />
        )}
      </Field>
      {error && (
        <p role="alert" className="text-sm text-red-700 dark:text-red-400">
          {error}
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        <Button type="submit" variant="primary">
          {o.save}
        </Button>
        <Button onClick={close}>{o.cancel}</Button>
        {step && (
          <Button
            variant="danger"
            onClick={() => {
              if (window.confirm(o.deleteConfirm(step.title))) remove(step.id);
            }}
          >
            {o.delete}
          </Button>
        )}
      </div>
    </form>
  );
}
