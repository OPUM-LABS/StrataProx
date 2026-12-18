import { useId, type ReactNode } from 'react';

export interface SegmentedOption<T extends string> {
  value: T;
  label: string;
  description?: ReactNode;
  badge?: string;
  icon?: ReactNode;
  /** Full name for screen readers when the visible label is short (e.g. `EN`). */
  ariaLabel?: string;
  /** Language of the label, for a language switch. */
  lang?: string;
}

interface SegmentedProps<T extends string> {
  label: string;
  value: T;
  options: readonly SegmentedOption<T>[];
  onChange: (value: T) => void;
  /** `pills` = compact inline buttons; `cards` = larger tiles with descriptions. */
  variant?: 'pills' | 'cards';
  columns?: 2 | 3 | 4;
  hint?: ReactNode;
  field?: string;
  /** Keep the label for screen readers only (when a question above already says it). */
  hideLabel?: boolean;
  /** `sm` = toolbar and table size; `mono` = technical values. */
  size?: 'sm';
  mono?: boolean;
}

const COLS = { 2: 'sm:grid-cols-2', 3: 'sm:grid-cols-3', 4: 'sm:grid-cols-2 xl:grid-cols-4' };

/**
 * Single-choice control built on native radio inputs, so arrow-key navigation and
 * screen-reader semantics come for free.
 */
export function Segmented<T extends string>({
  label,
  value,
  options,
  onChange,
  variant = 'pills',
  columns = 2,
  hint,
  field,
  hideLabel,
  size,
  mono,
}: SegmentedProps<T>) {
  const name = useId();
  const isCards = variant === 'cards';

  return (
    <fieldset data-field={field} className="flex flex-col gap-1.5">
      <legend
        className={
          hideLabel ? 'sr-only' : 'mb-1.5 text-sm font-medium text-slate-700 dark:text-slate-200'
        }
      >
        {label}
      </legend>
      <div
        className={
          isCards
            ? `grid grid-cols-1 gap-2 ${COLS[columns]}`
            : `inline-flex w-fit rounded-lg border border-slate-200 bg-slate-100 dark:border-slate-800 dark:bg-slate-950 ${size === 'sm' ? 'flex-nowrap gap-0.5 p-0.5' : 'flex-wrap gap-1 p-1'}`
        }
      >
        {options.map((opt) => {
          const checked = opt.value === value;
          return (
            <label key={opt.value} className="relative cursor-pointer">
              <input
                type="radio"
                name={name}
                value={opt.value}
                checked={checked}
                onChange={() => onChange(opt.value)}
                aria-label={opt.ariaLabel ?? opt.label}
                className="peer sr-only"
              />
              {isCards ? (
                <span
                  className={`flex h-full flex-col gap-1 rounded-lg border px-3.5 py-3 transition-colors peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-accent-500 ${
                    checked
                      ? 'border-accent-500 bg-accent-500/10 dark:bg-accent-500/10'
                      : 'border-slate-200 hover:border-slate-400 dark:border-slate-800 dark:hover:border-slate-600'
                  }`}
                >
                  <span className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm font-medium">
                    {opt.icon}
                    {opt.label}
                    {opt.badge && (
                      <span className="rounded bg-emerald-500/15 px-1.5 py-0.5 text-[10px] font-semibold tracking-wide text-emerald-800 uppercase dark:text-emerald-400">
                        {opt.badge}
                      </span>
                    )}
                  </span>
                  {opt.description && (
                    <span className="text-xs text-slate-600 dark:text-slate-400">
                      {opt.description}
                    </span>
                  )}
                </span>
              ) : (
                <span
                  lang={opt.lang}
                  className={`block rounded-md transition-colors ${size === 'sm' ? 'px-2 py-0.5 text-xs whitespace-nowrap' : 'px-3 py-1 text-sm'} ${mono ? 'font-mono' : ''} peer-focus-visible:outline-2 peer-focus-visible:outline-accent-500 ${
                    checked
                      ? 'bg-white font-medium text-slate-900 dark:bg-slate-800 dark:text-white'
                      : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
                  }`}
                >
                  {opt.label}
                </span>
              )}
            </label>
          );
        })}
      </div>
      {hint && <p className="text-xs text-slate-600 dark:text-slate-400">{hint}</p>}
    </fieldset>
  );
}
