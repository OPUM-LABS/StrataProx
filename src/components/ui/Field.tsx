// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { useId, type ReactNode } from 'react';
import { AssumedMark } from './AssumedMark.tsx';
import { ServerMark } from './ServerMark.tsx';
import { Info } from './Info.tsx';
import { useExplained, useQuiet } from './short.ts';

interface FieldProps {
  label: string;
  hint?: ReactNode;
  /** The hint also stays in the expert view: what cannot be undone, or what is wrong. */
  always?: boolean;
  /** Render prop receiving the input id and the id of the hint (for aria-describedby). */
  children: (id: string, describedBy: string | undefined) => ReactNode;
  className?: string;
  /** Anchor for “Go to setting” links from findings. */
  field?: string;
}

export function Field({ label, hint: given, always, children, className = '', field }: FieldProps) {
  const id = useId();
  const hint = useExplained(given, always);
  const quiet = useQuiet(always);
  const hintId = hint ? `${id}-hint` : undefined;
  return (
    <div data-field={field} className={`flex flex-col gap-1.5 ${className}`}>
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
        <label htmlFor={id} className="text-sm font-medium text-slate-700 dark:text-slate-200">
          {label}
        </label>
        {hint && quiet && (
          <Info of={label} id={hintId}>
            {hint}
          </Info>
        )}
        {field && <ServerMark field={field} />}
        {field && <AssumedMark field={field} />}
      </div>
      {children(id, hintId)}
      {hint && !quiet && (
        <p id={hintId} className="text-xs text-slate-600 dark:text-slate-400">
          {hint}
        </p>
      )}
    </div>
  );
}

export const inputClass =
  'w-full rounded-md border border-slate-300 bg-white px-3 py-1.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-accent-500 focus:ring-1 focus:ring-accent-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100';
