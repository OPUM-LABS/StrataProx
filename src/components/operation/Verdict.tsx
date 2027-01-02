// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { hasService } from '../../lib/service.ts';
import { ReadNow } from '../service/ReadNow.tsx';
import { useClusterState, useNow } from './useOperation.ts';
import { CircleCheck, CircleHelp, OctagonAlert, TriangleAlert } from 'lucide-react';
import { useDateLocale, useT } from '../../i18n/index.ts';
import { URGENCIES } from '../../engine/lineHelp.ts';
import { localDay } from '../../lib/routines.ts';
import type { Level, Verdict as Says } from '../../lib/verdict.ts';

const LOOK: Record<Level, { icon: typeof CircleCheck; box: string; className: string }> = {
  good: {
    ...{
      icon: CircleCheck,
      box: 'border-emerald-600 bg-emerald-50 dark:bg-emerald-500/10 dark:border-emerald-500',
    },
    className: 'text-emerald-700 dark:text-emerald-400',
  },
  warn: {
    ...{ icon: TriangleAlert, box: 'border-amber-500 bg-amber-50 dark:bg-amber-500/10' },
    className: 'text-amber-700 dark:text-amber-400',
  },
  bad: {
    ...{
      icon: OctagonAlert,
      box: 'border-red-600 bg-red-50 dark:bg-red-500/10 dark:border-red-500',
    },
    className: 'text-red-700 dark:text-red-400',
  },
  unknown: {
    ...{ icon: CircleHelp, box: 'border-slate-400 bg-slate-100 dark:bg-slate-900' },
    className: 'text-slate-600 dark:text-slate-400',
  },
};

/** The first sentence of the day: whether the cluster runs, and whether something needs me. */
export function Verdict({
  verdict,
  alone,
  news = null,
}: {
  verdict: Says;
  alone: boolean;
  /** Since which day, and how much. */
  news?: { day: string; count: number } | null;
}) {
  const dates = useDateLocale();
  const t = useT().output.operation.verdict;
  const { icon: Icon, box, className } = LOOK[verdict.level];
  const { counts, due } = verdict;
  const { readAt } = useClusterState();
  const now = useNow();
  // A server can have died a minute after the read: how old it is stands in the headline itself, and
  // the button beside it looks again (rounds 29 and 30).
  const at = readAt === '' ? '' : new Date(readAt).toLocaleString(dates, now - Date.parse(readAt) < 12 * 3_600_000 ? { timeStyle: 'short' } : { dateStyle: 'medium', timeStyle: 'short' }); // prettier-ignore
  const parts = [
    ...URGENCIES.filter((u) => counts[u] > 0).map((u) => t.counts[u](counts[u])),
    ...(due > 0 ? [t.due(due)] : []),
    ...(news
      ? [
          t.news(
            news.count,
            news.day === localDay(new Date(new Date().setDate(new Date().getDate() - 1)))
              ? null
              : new Date(`${news.day}T12:00:00`).toLocaleDateString(dates, { dateStyle: 'medium' }),
          ),
        ]
      : []),
  ];
  return (
    <div role="status" className={`flex items-start gap-3 rounded-md border-l-4 px-4 py-3 ${box}`}>
      <Icon className={`mt-0.5 h-6 w-6 shrink-0 ${className}`} aria-hidden />
      <div className="min-w-0">
        <p className="text-lg font-semibold">
          {at && `${t.asOf(at)}: `}
          {t.says[verdict.says](alone)}
        </p>
        {parts.length > 0 && <p className="text-sm">{parts.join(' · ')}</p>}
      </div>
      {hasService && readAt !== '' && <ReadNow />}
    </div>
  );
}
