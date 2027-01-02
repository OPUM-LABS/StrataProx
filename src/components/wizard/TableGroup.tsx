// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { Settings2 } from 'lucide-react';
import { useId, useState, type ReactNode } from 'react';
import { Info } from '../ui/Info.tsx';
import { Unfold } from '../ui/Unfold.tsx';

/** Lines of a table that belong together: the servers, the VMs, the remote maintenance. */
export function TableGroup({
  title,
  field,
  info,
  on,
  settings,
  children,
}: {
  title: string;
  field?: string;
  /** What these are. */
  info?: string;
  /** The bridge all of them are on. */
  on?: string | undefined;
  /** What is decided once for all of them: a button says how it is now, and opens it. */
  settings?: { now: string; label: string; children: ReactNode };
  children: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const id = useId();
  return (
    <section data-field={field} aria-label={title} className="not-first:mt-2">
      <div className="flex flex-wrap items-center gap-x-1.5 gap-y-1 bg-slate-100 px-2 py-1 text-xs dark:bg-slate-800">
        <h4 className="font-semibold">{title}</h4>
        {info && <Info of={title}>{info}</Info>}
        {on && <span className="text-slate-600 dark:text-slate-400">{on}</span>}
        {settings && (
          <button
            id={id}
            type="button"
            aria-expanded={open}
            aria-label={`${settings.label} ${settings.now}`}
            title={settings.label}
            onClick={() => setOpen(!open)}
            className="ml-auto inline-flex cursor-pointer items-center gap-1.5 rounded-md border border-slate-300 bg-white px-2 py-0.5 font-medium hover:border-accent-500 focus-visible:outline-2 focus-visible:outline-accent-500 dark:border-slate-600 dark:bg-slate-900"
          >
            <Settings2 className="h-3.5 w-3.5" aria-hidden />
            {settings.now}
          </button>
        )}
      </div>
      {settings && (
        // A link to one of these opens it: they are there, only not shown.
        <Unfold open={open} keep data-opened-by={id}>
          <div className="my-3 ml-1 flex flex-col gap-5 border-l-2 border-accent-500 pl-3">
            {settings.children}
          </div>
        </Unfold>
      )}
      <ul className="divide-y divide-slate-200 dark:divide-slate-800">{children}</ul>
    </section>
  );
}
