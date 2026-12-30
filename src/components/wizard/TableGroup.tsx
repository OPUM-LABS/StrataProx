import type { ReactNode } from 'react';
import { Info } from '../ui/Info.tsx';

/** Lines of a table that belong together: the servers, the VMs, the remote maintenance. */
export function TableGroup({
  title,
  field,
  info,
  on,
  children,
}: {
  title: string;
  field?: string;
  /** What these are. */
  info?: string;
  /** The bridge all of them are on. */
  on?: string | undefined;
  children: ReactNode;
}) {
  return (
    <section data-field={field} aria-label={title} className="not-first:mt-1">
      <h4 className="flex items-center gap-1.5 bg-slate-100 px-2 py-1 text-xs font-semibold dark:bg-slate-800">
        {title}
        {info && <Info of={title}>{info}</Info>}
        {on && <span className="font-normal text-slate-600 dark:text-slate-400">{on}</span>}
      </h4>
      <ul className="divide-y divide-slate-200 dark:divide-slate-800">{children}</ul>
    </section>
  );
}
