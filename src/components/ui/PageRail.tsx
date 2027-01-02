// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import type { LucideIcon } from 'lucide-react';
import { toHash, type Route } from '../../lib/hashNav.ts';
import { goesOn, useScrollCurrentIntoView } from '../../lib/useScrollCurrentIntoView.ts';
import { SectionList } from '../layout/SectionList.tsx';

export interface RailPage {
  route: Route;
  title: string;
  icon: LucideIcon;
  /** Something there waits for somebody. */
  count?: number;
  countLabel?: string;
}

/**
 * The left column of a part of the app: its pages, the open one marked, with its sections under it.
 * It is the same on each of them, so it is always clear where a page belongs.
 */
export function PageRail({
  label,
  pages,
  current,
  sections = true,
}: {
  label: string;
  pages: readonly RailPage[];
  /** null = none of them. */
  current: Route['view'] | null;
  /** Whether the open page shows its sections here. */
  sections?: boolean;
}) {
  const list = useScrollCurrentIntoView<HTMLUListElement>(current);
  return (
    <nav aria-label={label} className="print:hidden">
      <ul
        ref={list}
        className={`flex gap-1 overflow-x-auto max-sm:flex-wrap max-sm:overflow-visible lg:flex-col ${goesOn}`}
      >
        {pages.map(({ route, title, icon: Icon, count = 0, countLabel }) => {
          const active = route.view === current;
          return (
            <li key={title} className="shrink-0">
              <a
                href={toHash(route)}
                aria-current={active ? 'page' : undefined}
                className={`flex items-center gap-2.5 rounded-lg px-3 py-2 text-sm font-medium whitespace-nowrap transition-colors focus-visible:outline-2 focus-visible:outline-accent-500 lg:whitespace-normal ${
                  active
                    ? 'bg-slate-200/70 text-slate-900 dark:bg-slate-800 dark:text-white'
                    : 'text-slate-600 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-900'
                }`}
              >
                <Icon className="h-4 w-4 shrink-0" aria-hidden />
                <span className="min-w-0 flex-1">{title}</span>
                {count > 0 && (
                  <span
                    title={countLabel}
                    className="relative rounded-sm bg-amber-500 px-1.5 font-mono text-xs leading-4 font-semibold text-slate-950"
                  >
                    <span aria-hidden>{count}</span>
                    <span className="sr-only">{countLabel}</span>
                  </span>
                )}
              </a>
              {active && sections && <SectionList label={title} />}
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
