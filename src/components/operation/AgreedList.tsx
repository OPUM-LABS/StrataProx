// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { useDateLocale, useT } from '../../i18n/index.ts';
import { showDay } from '../../lib/days.ts';
import { toHash } from '../../lib/hashNav.ts';
import type { Routine } from '../../lib/routines.ts';

/** Points agreed on at the handover, each with its day and who sees to it. */
export function AgreedList({ of, title }: { of: readonly Routine[]; title: string }) {
  const t = useT().output.operation.agreed;
  const dates = useDateLocale();
  return (
    <div className="text-sm">
      <h3 className="font-semibold">{title}</h3>
      <ul className="mt-1 flex flex-col divide-y divide-slate-200 dark:divide-slate-800">
        {of.map(({ step, due, state }) => (
          <li key={step.key} className="flex flex-wrap justify-between gap-x-4 py-1.5">
            <span className="min-w-0 wrap-anywhere">{step.title}</span>
            <span
              className={
                state === 'overdue'
                  ? 'font-medium text-amber-800 dark:text-amber-300'
                  : 'text-slate-600 dark:text-slate-400'
              }
            >
              {[showDay(due!, dates), step.who].filter(Boolean).join(' · ')}
            </span>
          </li>
        ))}
      </ul>
      <a
        href={toHash({ view: 'output', tab: 'export' })}
        className="font-medium text-accent-700 underline underline-offset-2 dark:text-accent-400"
      >
        {t.go}
      </a>
    </div>
  );
}
