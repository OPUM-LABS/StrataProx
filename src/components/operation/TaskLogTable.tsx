// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { Trash2, X } from 'lucide-react';
import { useState } from 'react';
import { useDateLocale, useLocale, useT } from '../../i18n/index.ts';
import { entryTexts } from '../../lib/taskLog.ts';
import type { TaskLog } from '../../model/schema.ts';
import { useMayEdit } from '../../store/useMayEdit.ts';
import { useProject } from '../../store/projectStore.ts';
import { PhoneTable } from '../ui/PhoneTable.tsx';
import { Button } from '../ui/Button.tsx';
import { FormSection } from '../ui/FormSection.tsx';

const NONE: TaskLog[] = [];
const SHORT = 10;
const cell = 'py-1.5 pr-3 align-top';

/** What was done, by whom and with what result, the newest first. */
export function TaskLogTable() {
  const log = useProject((s) => s.taskLog ?? NONE);
  const remove = useProject((s) => s.deleteLogEntry);
  const forget = useProject((s) => s.forgetName);
  const canEdit = useMayEdit();
  const t = useT().output.operation;
  const dates = useDateLocale();
  const locale = useLocale();
  const [all, setAll] = useState(false);
  if (log.length === 0) return null;
  const sorted = log
    .map((e, i) => ({ e, i, says: entryTexts(e, locale) }))
    .sort((a, b) => b.e.day.localeCompare(a.e.day) || b.i - a.i);
  const shown = all ? sorted : sorted.slice(0, SHORT);
  const day = (d: string) =>
    new Date(`${d}T00:00:00Z`).toLocaleDateString(dates, { dateStyle: 'medium', timeZone: 'UTC' });
  return (
    <FormSection id="op-log" title={t.log.title} description={t.log.text}>
      <PhoneTable tabIndex={0} role="region" aria-label={t.log.title}>
        <table className="w-full text-left text-sm">
          <thead>
            <tr className="border-b border-slate-300 text-xs text-slate-600 dark:border-slate-700 dark:text-slate-400">
              {[t.task.day, t.log.task, t.task.by, t.task.result, t.task.logNote].map((h) => (
                <th key={h} scope="col" className="py-1.5 pr-3 font-medium whitespace-nowrap">
                  {h}
                </th>
              ))}
              <th scope="col">
                <span className="sr-only">{t.task.delete}</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {shown.map(({ e, i, says }) => (
              <tr key={i} className="border-b border-slate-200 last:border-0 dark:border-slate-800">
                <td className={`${cell} whitespace-nowrap tabular-nums`}>{day(e.day)}</td>
                <td className={`${cell} min-w-40`}>{says.title}</td>
                <td className={cell}>
                  {says.who || '–'}
                  {e.who && e.by !== 'read' && canEdit && (
                    <button
                      type="button"
                      aria-label={t.log.forget(e.who)}
                      title={t.log.forget(e.who)}
                      onClick={() => window.confirm(t.log.forgetConfirm(e.who)) && forget(e.who)}
                      className="ml-1 cursor-pointer rounded p-0.5 align-middle text-slate-500 hover:bg-slate-100 focus-visible:outline-2 focus-visible:outline-accent-500 dark:hover:bg-slate-800"
                    >
                      <X className="h-3.5 w-3.5" aria-hidden />
                    </button>
                  )}
                </td>
                <td
                  className={`${cell} whitespace-nowrap ${e.result === 'problem' ? 'font-medium text-red-700 dark:text-red-400' : ''}`}
                >
                  {t.task.results[e.result]}
                </td>
                <td className={`${cell} min-w-48 wrap-anywhere whitespace-pre-line`}>
                  {says.note}
                </td>
                <td className="py-0.5 text-right">
                  <Button
                    variant="ghost"
                    aria-label={t.log.delete(says.title, day(e.day))}
                    title={t.log.delete(says.title, day(e.day))}
                    icon={<Trash2 className="h-3.5 w-3.5" aria-hidden />}
                    onClick={() =>
                      window.confirm(t.log.deleteConfirm(says.title, day(e.day))) && remove(i)
                    }
                  />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </PhoneTable>
      {sorted.length > SHORT && (
        <div>
          <Button onClick={() => setAll(!all)}>
            {all ? t.log.less : t.log.all(sorted.length)}
          </Button>
        </div>
      )}
    </FormSection>
  );
}
