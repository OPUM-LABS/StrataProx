import { Info } from 'lucide-react';
import type { ReactNode } from 'react';

/** Neutral explanatory note inside a step (not a validation finding). */
export function Callout({ children }: { children: ReactNode }) {
  return (
    <div className="flex gap-2.5 rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-xs text-slate-900 dark:border-slate-900/60 dark:bg-slate-950/40 dark:text-slate-200">
      <Info className="mt-px h-3.5 w-3.5 shrink-0" aria-hidden />
      <div>{children}</div>
    </div>
  );
}
