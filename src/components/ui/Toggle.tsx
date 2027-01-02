// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { useId, type ReactNode } from 'react';
import { AssumedMark } from './AssumedMark.tsx';
import { InactiveNote } from './InactiveNote.tsx';
import { Info } from './Info.tsx';
import { useExplained, useQuiet } from './short.ts';

interface ToggleProps {
  label: string;
  description?: ReactNode;
  /** The description also stays in the expert view. */
  always?: boolean;
  checked: boolean;
  onChange: (checked: boolean) => void;
  field?: string;
  /** The option does nothing with the current choices: greyed out, with this reason. */
  inactive?: string;
}

export function Toggle({
  label,
  description: given,
  always,
  checked,
  onChange,
  field,
  inactive,
}: ToggleProps) {
  const id = useId();
  const description = useExplained(given, always);
  const quiet = useQuiet(always);
  const described = [description && `${id}-desc`, inactive && `${id}-inactive`]
    .filter(Boolean)
    .join(' ');
  return (
    <div data-field={field} className="flex items-start justify-between gap-4">
      <div className="min-w-0">
        <div>
          <label
            htmlFor={id}
            className={`text-sm font-medium ${inactive ? 'text-slate-600 dark:text-slate-400' : 'cursor-pointer text-slate-700 dark:text-slate-200'}`}
          >
            {label}
          </label>{' '}
          {description && quiet && (
            <Info of={label} id={`${id}-desc`}>
              {description}
            </Info>
          )}
          {field && <AssumedMark field={field} />}
          {description && !quiet && (
            <p id={`${id}-desc`} className="mt-0.5 text-xs text-slate-600 dark:text-slate-400">
              {description}
            </p>
          )}
        </div>
        {inactive && (
          <div className="mt-1">
            <InactiveNote id={`${id}-inactive`} text={inactive} />
          </div>
        )}
      </div>
      <button
        id={id}
        type="button"
        role="switch"
        aria-checked={checked}
        aria-describedby={described || undefined}
        disabled={Boolean(inactive)}
        onClick={() => onChange(!checked)}
        className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-sm transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-500 disabled:cursor-not-allowed disabled:opacity-40 ${
          checked && !inactive ? 'bg-accent-500' : 'bg-slate-300 dark:bg-slate-700'
        }`}
      >
        <span
          className={`inline-block h-4 w-4 rounded-sm bg-white transition-transform ${
            checked ? 'translate-x-6' : 'translate-x-1'
          }`}
        />
      </button>
    </div>
  );
}
