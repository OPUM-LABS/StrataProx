// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import type { ReactNode } from 'react';

/** One frame around lines that open, maybe in groups: what a page has to say, one line each. */
export const LineBox = ({ children }: { children: ReactNode }) => (
  <div className="@container divide-y divide-slate-200 overflow-hidden rounded-md border border-slate-300 bg-white dark:divide-slate-800 dark:border-slate-700 dark:bg-slate-950/40">
    {children}
  </div>
);

export const LineGroup = ({ title, children }: { title: string; children: ReactNode }) => (
  <div>
    <h4 className="px-3 pt-2.5 pb-1 text-xs font-semibold text-slate-600 dark:text-slate-400">
      {title}
    </h4>
    {children}
  </div>
);
