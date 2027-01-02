// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import type { ReactNode } from 'react';

/**
 * Sections about one thing, under a heading of their own: the plan, the switches, the servers. The
 * list on the left names it too (lib/sections.ts reads `data-block`).
 */
export function PageBlock({
  n,
  title,
  text,
  children,
}: {
  /** Its place in the order of the work. */
  n: number;
  title: string;
  text: string;
  children: ReactNode;
}) {
  return (
    <div data-block={title} className="flex flex-col gap-4 not-first:mt-4">
      <p className="flex flex-wrap items-baseline gap-x-3 gap-y-0.5 border-b border-slate-300 pb-1.5 dark:border-slate-700">
        <span className="text-lg font-semibold">
          <span className="mr-2 font-mono text-accent-700 dark:text-accent-400">{n}</span>
          {title}
        </span>
        <span className="text-sm text-slate-600 dark:text-slate-400">{text}</span>
      </p>
      {children}
    </div>
  );
}
