// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { ArrowDown, ArrowUp, Trash2, X } from 'lucide-react';
import { useId } from 'react';
import type { ServiceView } from '../../engine/services.ts';
import { useT } from '../../i18n/index.ts';
import type { Service } from '../../model/schema.ts';
import { Button } from '../ui/Button.tsx';
import { Field, inputClass } from '../ui/Field.tsx';
import { FormSection } from '../ui/FormSection.tsx';
import { Toggle } from '../ui/Toggle.tsx';
import { ValidatedInput } from '../ui/ValidatedInput.tsx';
import { InsideLine } from './InsideLine.tsx';
import { PartLine, StateMark } from './ServiceMarks.tsx';

const small =
  'rounded-sm border border-slate-300 p-1 hover:bg-slate-100 focus-visible:outline-2 focus-visible:outline-accent-500 disabled:cursor-not-allowed disabled:opacity-40 dark:border-slate-700 dark:hover:bg-slate-800';

/** One service: its guests in their order, what it needs, and who has to know. */
export function ServiceCard({
  view,
  all,
  free,
  canEdit,
  startsOpen,
  onChange,
  onRemove,
}: {
  view: ServiceView;
  all: readonly Service[];
  /** Guests that can still join it. */
  free: readonly { id: number; name: string }[];
  canEdit: boolean;
  startsOpen: boolean;
  onChange: (patch: Partial<Service>) => void;
  onRemove: () => void;
}) {
  const t = useT().services;
  const { service: s, parts, state, needs, neededBy } = view;
  const others = all.filter((x) => x.id !== s.id);
  const list = useId();
  const swap = (i: number, by: number) => {
    const guests = [...s.guests];
    [guests[i], guests[i + by]] = [guests[i + by]!, guests[i]!];
    onChange({ guests });
  };
  return (
    <FormSection
      id={`service-${s.id}`}
      title={s.name}
      startsFolded={!startsOpen}
      aside={parts.length > 0 && <StateMark state={state} mayBeOff={s.mayBeOff === true} />}
    >
      <fieldset disabled={!canEdit} className="contents">
        <Field label={t.name}>
          {(id) => (
            <ValidatedInput
              id={id}
              className="max-w-80"
              value={s.name}
              parse={(text) => {
                const name = text.trim();
                return name === '' || name.length > 80
                  ? { ok: false, error: t.addHint }
                  : others.some((x) => x.name.toLowerCase() === name.toLowerCase())
                    ? { ok: false, error: t.addBad }
                    : { ok: true, value: name };
              }}
              onCommit={(name) => onChange({ name })}
            />
          )}
        </Field>
        <div className="flex flex-col gap-2">
          <p id={list} className="text-sm font-medium">
            {t.guests}
          </p>
          {parts.length === 0 && <p className="text-sm">{t.noGuests}</p>}
          <ol aria-labelledby={list} className="flex flex-col gap-1">
            {parts.map((p, i) => (
              <li
                key={p.id}
                className="flex items-center gap-2 bg-white dark:bg-slate-900 rounded-sm border border-slate-200 px-2 py-1.5 text-sm dark:border-slate-800"
              >
                <span className="w-5 shrink-0 text-right tabular-nums" aria-hidden>
                  {i + 1}.
                </span>
                <span className="min-w-0 flex-1">
                  <PartLine part={p} />
                  <InsideLine guest={p.id} short />
                </span>
                {canEdit && (
                  <span className="flex shrink-0 gap-1">
                    {parts.length > 1 && (
                      <>
                        <button
                          type="button"
                          className={small}
                          aria-label={t.up(p.name)}
                          title={t.up(p.name)}
                          disabled={i === 0}
                          onClick={() => swap(i, -1)}
                        >
                          <ArrowUp className="h-3.5 w-3.5" aria-hidden />
                        </button>
                        <button
                          type="button"
                          className={small}
                          aria-label={t.down(p.name)}
                          title={t.down(p.name)}
                          disabled={i === parts.length - 1}
                          onClick={() => swap(i, 1)}
                        >
                          <ArrowDown className="h-3.5 w-3.5" aria-hidden />
                        </button>
                      </>
                    )}
                    <button
                      type="button"
                      className={small}
                      aria-label={t.takeOut(p.name)}
                      title={t.takeOut(p.name)}
                      onClick={() => onChange({ guests: s.guests.filter((g) => g !== p.id) })}
                    >
                      <X className="h-3.5 w-3.5" aria-hidden />
                    </button>
                  </span>
                )}
              </li>
            ))}
          </ol>
          {canEdit && free.length > 0 && (
            <label className="flex w-fit max-w-full flex-col gap-1 text-sm">
              {t.addGuest}
              <select
                value=""
                onChange={(e) =>
                  e.target.value && onChange({ guests: [...s.guests, Number(e.target.value)] })
                }
                className={`${inputClass} w-auto!`}
              >
                <option value="">{t.choose}</option>
                {free.map((g) => (
                  <option key={g.id} value={g.id}>
                    {g.name} ({g.id})
                  </option>
                ))}
              </select>
              <span className="text-xs text-slate-600 dark:text-slate-400">{t.guestsHint}</span>
            </label>
          )}
        </div>
        {(canEdit ? others.length > 0 : needs.length > 0) && (
          <div className="flex flex-col gap-1.5 text-sm">
            <p className="font-medium">{t.needs}</p>
            <div className="flex flex-wrap gap-x-5 gap-y-1">
              {(canEdit ? others : needs).map((x) => (
                <label key={x.id} className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={s.needs.includes(x.id)}
                    onChange={(e) =>
                      onChange({
                        needs: e.target.checked
                          ? [...s.needs, x.id]
                          : s.needs.filter((id) => id !== x.id),
                      })
                    }
                    className="h-4 w-4 accent-accent-500"
                  />
                  {x.name}
                </label>
              ))}
            </div>
            <p className="text-xs text-slate-600 dark:text-slate-400">{t.needsHint}</p>
          </div>
        )}
        {neededBy.length > 0 && (
          <p className="text-sm">{t.neededBy(neededBy.map((x) => x.name).join(', '))}</p>
        )}
        <Field label={t.contact} hint={t.contactHint}>
          {(id, describedBy) => (
            <input
              id={id}
              aria-describedby={describedBy}
              value={s.contact}
              maxLength={300}
              onChange={(e) => onChange({ contact: e.target.value })}
              className={inputClass}
            />
          )}
        </Field>
        <Field label={t.note} hint={t.noteHint}>
          {(id, describedBy) => (
            <textarea
              id={id}
              aria-describedby={describedBy}
              rows={2}
              value={s.note}
              maxLength={1000}
              onChange={(e) => onChange({ note: e.target.value })}
              className={inputClass}
            />
          )}
        </Field>
        <Toggle
          label={t.mayBeOff}
          description={t.mayBeOffHint}
          checked={s.mayBeOff === true}
          onChange={(on) => onChange({ mayBeOff: on ? true : undefined })}
        />
        {canEdit && (
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <Button
              variant="danger"
              icon={<Trash2 className="h-4 w-4" aria-hidden />}
              onClick={onRemove}
            >
              {t.remove}
            </Button>
            <span className="text-xs text-slate-600 dark:text-slate-400">{t.removeText}</span>
          </div>
        )}
      </fieldset>
    </FormSection>
  );
}
