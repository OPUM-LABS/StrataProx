import type { ReactNode } from 'react';

/** Lines of a table that belong together: the servers, the VMs, the remote maintenance. */
export function TableGroup({
  title,
  field,
  head,
  children,
}: {
  title: string;
  field?: string;
  /** What all of them are on, below the title. */
  head?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section data-field={field} aria-label={title} className="not-first:mt-1">
      <h4 className="bg-slate-100 px-2 py-1 text-xs font-semibold dark:bg-slate-800">{title}</h4>
      {head}
      <ul className="divide-y divide-slate-200 dark:divide-slate-800">{children}</ul>
    </section>
  );
}
