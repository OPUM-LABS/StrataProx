import type { ReactNode } from 'react';

/** A part of an overview, in one frame. */
export function Box({ title, children }: { title?: string; children: ReactNode }) {
  return (
    <section className="flex min-w-0 flex-col gap-3 rounded-sm border border-slate-300 bg-white p-4 dark:border-slate-700 dark:bg-slate-900">
      {title && <h2 className="text-base font-semibold">{title}</h2>}
      {children}
    </section>
  );
}
