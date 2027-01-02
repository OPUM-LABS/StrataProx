// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { Check } from 'lucide-react';

/** Cards of which several can be chosen; native checkboxes, so the keyboard works by itself. */
export function ChoiceCards<T extends string>({
  label,
  options,
  chosen,
  onChange,
}: {
  label: string;
  options: readonly { value: T; label: string; description: string }[];
  chosen: readonly T[];
  /** The chosen ones in the order of the options. */
  onChange: (chosen: T[]) => void;
}) {
  return (
    <fieldset className="grid gap-2 sm:grid-cols-3">
      <legend className="sr-only">{label}</legend>
      {options.map((o) => {
        const on = chosen.includes(o.value);
        return (
          <label
            key={o.value}
            className={`flex cursor-pointer items-start gap-2.5 rounded-md border px-3 py-2.5 transition-colors hover:border-accent-500 has-focus-visible:outline-2 has-focus-visible:outline-accent-500 ${on ? 'border-accent-500 bg-accent-500/14' : 'border-slate-300 dark:border-slate-700'}`}
          >
            <input
              type="checkbox"
              checked={on}
              onChange={() =>
                onChange(
                  options
                    .map((x) => x.value)
                    .filter((v) => (v === o.value ? !on : chosen.includes(v))),
                )
              }
              className="sr-only"
            />
            <span
              aria-hidden
              className={`mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded-xs border ${on ? 'border-accent-600 bg-accent-600 text-white' : 'border-slate-400 dark:border-slate-600'}`}
            >
              {on && <Check className="h-3 w-3" strokeWidth={3} />}
            </span>
            <span className="min-w-0">
              <span className="block text-sm font-medium">{o.label}</span>
              <span className="mt-0.5 block text-xs text-slate-600 dark:text-slate-400">
                {o.description}
              </span>
            </span>
          </label>
        );
      })}
    </fieldset>
  );
}
