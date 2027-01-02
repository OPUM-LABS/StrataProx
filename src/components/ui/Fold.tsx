// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { ChevronRight } from 'lucide-react';
import type { ReactNode } from 'react';

interface FoldProps {
  /** To go there from elsewhere. */
  id?: string;
  title: string;
  /** How it is set now, so that it can stay closed. */
  text?: string;
  /** Open from the start, as it is not what most designs have. */
  startsOpen?: boolean;
  children: ReactNode;
}

/**
 * Settings of a section that few designs need: one line that says how they are set. A dot marks
 * an open finding in it; links to a setting open it (lib/focusField.ts).
 */
/** Those somebody has opened, as long as the page is there: whoever comes back finds them so. */
const leftOpen = new Set<string>();

export function Fold({ id, title, text, startsOpen = false, children }: FoldProps) {
  return (
    <details
      id={id}
      open={startsOpen || (id !== undefined && leftOpen.has(id)) || undefined}
      onToggle={(e) => {
        if (!id) return;
        if (e.currentTarget.open) leftOpen.add(id);
        else leftOpen.delete(id);
      }}
      className="group/fold bg-white dark:bg-slate-900 rounded-sm border border-slate-200 dark:border-slate-800"
    >
      <summary className="flex cursor-pointer list-none items-start gap-2 px-4 py-2.5 focus-visible:outline-2 focus-visible:outline-accent-500">
        <ChevronRight
          aria-hidden
          className="mt-0.5 h-4 w-4 shrink-0 transition-transform [[open]>summary>&]:rotate-90"
        />
        <span className="min-w-0 flex-1 text-sm font-semibold text-slate-900 dark:text-slate-100">
          {title}
          {text && (
            <span className="block text-xs font-normal text-slate-600 dark:text-slate-400">
              {text}
            </span>
          )}
        </span>
        <span
          aria-hidden
          className="mt-1.5 hidden h-2 w-2 shrink-0 rounded-full bg-amber-500 group-has-[[data-finding]]/fold:block group-has-[[data-finding=critical]]/fold:bg-red-500 group-open/fold:hidden"
        />
      </summary>
      <div className="flex flex-col gap-4 border-t border-slate-200 px-4 py-3.5 dark:border-slate-800">
        {children}
      </div>
    </details>
  );
}
