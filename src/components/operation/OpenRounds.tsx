// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { ArrowRight, Construction } from 'lucide-react';
import { useDateLocale, useT } from '../../i18n/index.ts';
import { toHash } from '../../lib/hashNav.ts';
import type { OpenRound } from '../../lib/openRounds.ts';

/** What was begun and is not finished: before everything else, as a server may be empty for it. */
export function OpenRounds({ rounds }: { rounds: readonly OpenRound[] }) {
  const t = useT().output.operation.rounds;
  const { wait } = useT().projects.change;
  const dates = useDateLocale();
  if (rounds.length === 0) return null;
  return (
    <ul className="flex flex-col gap-2">
      {rounds.map((r) => (
        <li key={`${r.kind} ${r.name}`}>
          <a
            href={toHash(r.route)}
            className="flex items-start justify-between gap-3 rounded-md border-l-4 border-amber-500 bg-amber-50 dark:bg-amber-500/10 px-4 py-3 text-sm hover:bg-amber-500/20 focus-visible:outline-2 focus-visible:outline-accent-500"
          >
            <Construction
              className="mt-0.5 h-4 w-4 shrink-0 text-amber-700 dark:text-amber-300"
              aria-hidden
            />
            <span className="min-w-0 flex-1 wrap-anywhere">
              <span className="font-semibold">{t.titles[r.kind]}</span>
              {r.since && (
                <span className="text-slate-600 dark:text-slate-400">
                  {' · '}
                  {t.since(
                    new Date(r.since).toLocaleString(dates, {
                      dateStyle: 'medium',
                      timeStyle: 'short',
                    }),
                  )}
                </span>
              )}
              {r.name && <span className="block">{t.at[r.kind](r.name, r.begun)}</span>}
              {r.halfway && (
                <span className="block font-medium text-red-700 dark:text-red-400">
                  {t.halfway(r.halfway)}
                </span>
              )}
              {r.after && <span className="block">{t.after(r.after)}</span>}
              {r.waits && (
                <span className="block">
                  {wait.until(
                    new Date(`${r.waits.until}T12:00:00`).toLocaleDateString(dates, {
                      dateStyle: 'medium',
                    }),
                    r.waits.what,
                  )}
                </span>
              )}
            </span>
            <span className="inline-flex shrink-0 items-center gap-1 font-medium text-accent-700 dark:text-accent-400">
              {r.after ? t.toOpen : t.go}
              <ArrowRight className="h-4 w-4" aria-hidden />
            </span>
          </a>
        </li>
      ))}
    </ul>
  );
}
