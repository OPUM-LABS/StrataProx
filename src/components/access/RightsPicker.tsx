// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { ChevronRight } from 'lucide-react';
import { useState } from 'react';
import { useT } from '../../i18n/index.ts';
import { customerRight, projectRight, tidy, type Given, type Rights } from '../../lib/rights.ts';
import { customerName } from '../../lib/rightsText.ts';
import type { CustomerState } from '../../lib/serviceTypes.ts';
import { Toggle } from '../ui/Toggle.tsx';
import { Unfold } from '../ui/Unfold.tsx';

const LEVELS = ['none', 'view', 'edit'] as const;

/**
 * What one person may see and change: a line for everybody, one per customer, and below it the
 * projects for exceptions. Each line shows what counts there in the end, wherever it comes from.
 */
export function RightsPicker({
  rights,
  customers,
  onChange,
}: {
  rights: Rights;
  customers: readonly CustomerState[];
  onChange: (rights: Rights) => void;
}) {
  const t = useT();
  const r = t.service.access.users.rights;
  const [open, setOpen] = useState<string[]>([]);
  const customerOf = (p: string) =>
    customers.find((c) => c.projects.some((x) => x.id === p))?.id ?? '';
  const set = (next: Rights) => onChange(tidy(next, customerOf));
  const shown = customers.filter((c) => c.projects.length > 0 || c.servers.length > 0 || c.name);
  return (
    <fieldset className="flex flex-col gap-2">
      <legend className="mb-1 text-sm font-medium">{r.title}</legend>
      <div className="bg-white dark:bg-slate-900 rounded-sm border border-slate-300 dark:border-slate-700">
        <Line
          name={r.all}
          hint={r.allHint}
          value={rights.all ?? 'none'}
          onChange={(g) => {
            const next = { ...rights };
            if (g === 'none') delete next.all;
            else next.all = g;
            set(next);
          }}
        />
        <ul className="flex flex-col divide-y divide-slate-200 border-t border-slate-300 dark:divide-slate-800 dark:border-slate-700">
          {shown.map((c) => {
            const name = customerName(c, t);
            const isOpen = open.includes(c.id);
            const exceptions = c.projects.filter((p) => rights.projects?.[p.id]).length;
            return (
              <li key={c.id}>
                <Line
                  name={name}
                  own={rights.customers?.[c.id] !== undefined}
                  hint={exceptions > 0 ? r.exceptions(exceptions) : undefined}
                  value={customerRight(rights, c.id) ?? 'none'}
                  onChange={(g) =>
                    set({ ...rights, customers: { ...rights.customers, [c.id]: g } })
                  }
                  fold={
                    c.projects.length > 0 ? (
                      <button
                        type="button"
                        aria-expanded={isOpen}
                        aria-label={r.projectsOf(name)}
                        onClick={() =>
                          setOpen(isOpen ? open.filter((x) => x !== c.id) : [...open, c.id])
                        }
                        className="cursor-pointer rounded-sm p-1 hover:bg-slate-100 focus-visible:outline-2 focus-visible:outline-accent-500 dark:hover:bg-slate-800"
                      >
                        <ChevronRight
                          aria-hidden
                          className={`h-4 w-4 transition-transform ${isOpen ? 'rotate-90' : ''}`}
                        />
                      </button>
                    ) : null
                  }
                />
                <Unfold open={isOpen}>
                  <ul className="flex flex-col divide-y divide-slate-200 border-t border-slate-200 bg-slate-500/5 pl-8 dark:divide-slate-800 dark:border-slate-800">
                    {c.projects.map((p) => (
                      <li key={p.id}>
                        <Line
                          name={p.name}
                          own={rights.projects?.[p.id] !== undefined}
                          value={projectRight(rights, p.id, c.id) ?? 'none'}
                          onChange={(g) =>
                            set({ ...rights, projects: { ...rights.projects, [p.id]: g } })
                          }
                        />
                      </li>
                    ))}
                  </ul>
                </Unfold>
              </li>
            );
          })}
        </ul>
      </div>
      <Toggle
        label={r.team}
        description={r.teamText}
        checked={rights.team === true}
        onChange={(team) => {
          const next = { ...rights };
          if (team) next.team = true;
          else delete next.team;
          onChange(next);
        }}
      />
    </fieldset>
  );
}

function Line({
  name,
  value,
  onChange,
  hint,
  own = false,
  fold = null,
}: {
  name: string;
  value: Given;
  onChange: (g: Given) => void;
  hint?: string | undefined;
  /** Set for this line itself, not taken over from the one above. */
  own?: boolean;
  fold?: React.ReactNode;
}) {
  const r = useT().service.access.users.rights;
  return (
    <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1.5 px-3 py-2">
      <span className="flex min-w-0 flex-1 basis-48 items-center gap-1">
        {fold ?? <span aria-hidden className="w-6 shrink-0" />}
        <span className="min-w-0">
          <span className={`block text-sm wrap-anywhere ${own ? 'font-semibold' : ''}`}>
            {name}
          </span>
          {hint && <span className="block text-xs text-slate-600 dark:text-slate-400">{hint}</span>}
        </span>
      </span>
      <span role="radiogroup" aria-label={r.of(name)} className="flex">
        {LEVELS.map((g) => (
          <button
            key={g}
            type="button"
            role="radio"
            aria-checked={value === g}
            onClick={() => onChange(g)}
            className={`cursor-pointer border border-slate-300 px-2.5 py-1 text-xs not-first:-ml-px first:rounded-l-sm last:rounded-r-sm focus-visible:z-10 focus-visible:outline-2 focus-visible:outline-accent-500 dark:border-slate-700 ${
              value === g
                ? 'z-1 border-accent-500 bg-accent-500/14 font-semibold'
                : 'hover:bg-slate-100 dark:hover:bg-slate-800'
            }`}
          >
            {r.levels[g]}
          </button>
        ))}
      </span>
    </div>
  );
}
