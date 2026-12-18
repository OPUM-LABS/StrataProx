import { ChevronRight } from 'lucide-react';
import type { ReactNode } from 'react';
import { useT } from '../../i18n/index.ts';

/**
 * Expert settings of a step, folded under one line that says what is set. Findings that
 * point to a field inside open it (lib/focusField.ts opens the enclosing <details>).
 */
export function Advanced({ summary, children }: { summary: string; children: ReactNode }) {
  const t = useT();
  return (
    <details className="group/adv rounded-xl border border-slate-200 dark:border-slate-800">
      <summary className="flex cursor-pointer list-none flex-wrap items-center gap-x-3 gap-y-1 px-5 py-4 focus-visible:outline-2 focus-visible:outline-accent-500">
        <span className="flex items-center gap-2 text-sm font-semibold">
          <ChevronRight
            className="h-4 w-4 transition-transform group-open/adv:rotate-90"
            aria-hidden
          />
          {t.common.advanced}
        </span>
        <span className="text-xs text-slate-600 dark:text-slate-400">{summary}</span>
      </summary>
      <div className="flex flex-col gap-4 border-t border-slate-200 p-4 dark:border-slate-800">
        {children}
      </div>
    </details>
  );
}
