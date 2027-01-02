// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { useDraft, useHasDraft } from '../../store/useDraft.ts';
import { CalendarClock } from 'lucide-react';
import { useState } from 'react';
import { useDateLocale, useT } from '../../i18n/index.ts';
import { localDay } from '../../lib/routines.ts';
import type { Change } from '../../model/schema.ts';
import { useProject } from '../../store/projectStore.ts';
import { Button } from '../ui/Button.tsx';
import { Field, inputClass } from '../ui/Field.tsx';

/** The change waits for something, such as a delivery: no reminder until that day. */
export function WaitUntil({ change }: { change: Change }) {
  const t = useT().projects.change.wait;
  const dates = useDateLocale();
  const set = useProject((s) => s.setWait);
  const typed = useHasDraft('change waits for');
  const [asking, setAsking] = useState(typed);
  const [day, setDay] = useState(change.waitUntil ?? '');
  const [what, setWhat, kept] = useDraft('change waits for', change.waitFor ?? '');
  if (!asking)
    return (
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
        {change.waitUntil && (
          <span>
            {t.until(
              new Date(`${change.waitUntil}T12:00:00`).toLocaleDateString(dates, {
                dateStyle: 'medium',
              }),
              change.waitFor ?? '',
            )}
          </span>
        )}
        <Button
          variant="ghost"
          icon={<CalendarClock className="h-4 w-4" aria-hidden />}
          onClick={() => setAsking(true)}
        >
          {change.waitUntil ? t.change : t.add}
        </Button>
        {change.waitUntil && (
          <Button variant="ghost" onClick={() => set('', '')}>
            {t.stop}
          </Button>
        )}
      </div>
    );
  return (
    <form
      className="flex flex-wrap items-end gap-3 bg-white dark:bg-slate-900 rounded-md border border-slate-300 p-3 dark:border-slate-700"
      onSubmit={(e) => {
        e.preventDefault();
        set(day, what);
        kept();
        setAsking(false);
      }}
    >
      <Field label={t.day} hint={t.hint}>
        {(id, hint) => (
          <input
            id={id}
            type="date"
            required
            autoFocus
            min={localDay()}
            aria-describedby={hint}
            value={day}
            onChange={(e) => setDay(e.target.value)}
            className={`${inputClass} w-44!`}
          />
        )}
      </Field>
      <Field label={t.what} className="min-w-0 flex-1 basis-64">
        {(id) => (
          <input
            id={id}
            value={what}
            maxLength={200}
            placeholder={t.example}
            onChange={(e) => setWhat(e.target.value)}
            className={inputClass}
          />
        )}
      </Field>
      <Button type="submit" variant="primary" disabled={!day}>
        {t.save}
      </Button>
      <Button
        onClick={() => {
          kept();
          setAsking(false);
        }}
      >
        {t.cancel}
      </Button>
    </form>
  );
}
