// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import type { ReactNode } from 'react';

export interface ServerChoice {
  /** A server's number, or whatever else tells the choices apart. */
  key: number;
  label: string;
  /** Not the name of a server but words, such as “All servers”. */
  words?: boolean;
  /** Beside the name, e.g. a dot for names of its own. */
  mark?: ReactNode;
}

/** Which server the panel below is about: one button for each. */
export function ServerPick({
  label,
  choices,
  value,
  onChange,
}: {
  label: string;
  choices: readonly ServerChoice[];
  value: number;
  onChange: (key: number) => void;
}) {
  return (
    <div role="group" aria-label={label} className="flex flex-wrap items-center gap-2">
      <span aria-hidden className="text-sm text-slate-600 dark:text-slate-400">
        {label}
      </span>
      <div className="inline-flex flex-wrap gap-1 rounded-lg border border-slate-200 bg-slate-100 p-1 dark:border-slate-800 dark:bg-slate-900">
        {choices.map((c) => (
          <button
            key={c.key}
            type="button"
            aria-pressed={c.key === value}
            onClick={() => onChange(c.key)}
            className={`rounded-md px-2.5 py-1 text-left text-xs focus-visible:outline-2 focus-visible:outline-accent-500 ${c.words ? '' : 'font-mono'} ${
              c.key === value
                ? 'bg-white font-semibold dark:bg-slate-800'
                : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
            }`}
          >
            {c.label}
            {c.mark}
          </button>
        ))}
      </div>
    </div>
  );
}
