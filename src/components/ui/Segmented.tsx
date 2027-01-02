// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { AssumedMark } from './AssumedMark.tsx';
import { Picture, type PictureOf } from './Picture.tsx';
import { useContext, useId, type ReactNode } from 'react';
import { InactiveNote } from './InactiveNote.tsx';
import { Info } from './Info.tsx';
import { ShortContext, useExplained, useQuiet } from './short.ts';

export interface SegmentedOption<T extends string> {
  value: T;
  label: string;
  description?: ReactNode;
  badge?: string;
  icon?: ReactNode;
  /** A drawing above the label (cards only); the description then opens behind the (i). */
  picture?: PictureOf;
  /** With a drawing: a few words below the label that everybody sees. */
  line?: string;
  /** Full name for screen readers when the visible label is short (e.g. `EN`). */
  ariaLabel?: string;
  /** Language of the label, for a language switch. */
  lang?: string;
  /** Not available with the current choices (say why next to the control). */
  disabled?: boolean;
}

interface SegmentedProps<T extends string> {
  label: string;
  /** null = nothing chosen yet. */
  value: T | null;
  options: readonly SegmentedOption<T>[];
  onChange: (value: T) => void;
  /** `pills` = compact inline buttons; `cards` = larger tiles with descriptions. */
  variant?: 'pills' | 'cards';
  columns?: 2 | 3 | 4;
  hint?: ReactNode;
  /** The hint also stays in the expert view. */
  always?: boolean;
  field?: string;
  /** Keep the label for screen readers only (when a question above already says it). */
  hideLabel?: boolean;
  /** `sm` = toolbar and table size; `mono` = technical values. */
  size?: 'sm';
  mono?: boolean;
  /** The option does nothing with the current choices: greyed out, with this reason. */
  inactive?: string;
}

const COLS = { 2: 'sm:grid-cols-2', 3: 'sm:grid-cols-3', 4: 'sm:grid-cols-2 xl:grid-cols-4' };

/** The one active look of cards and segments: a warm tint, an orange edge, high-contrast text. */
const ACTIVE = 'bg-accent-500/14 text-slate-900 dark:text-slate-100';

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
  hint: given,
  always,
  field,
  hideLabel,
  size,
  mono,
  inactive,
}: SegmentedProps<T>) {
  const name = useId();
  const hint = useExplained(given, always);
  const short = useContext(ShortContext);
  const quiet = useQuiet(always);
  const isCards = variant === 'cards';

  return (
    <fieldset
      data-field={field}
      disabled={Boolean(inactive)}
      className={`flex min-w-0 flex-col gap-1.5 ${inactive ? 'cursor-not-allowed' : ''}`}
    >
      <legend
        className={
          hideLabel ? 'sr-only' : 'mb-1.5 text-sm font-medium text-slate-700 dark:text-slate-200'
        }
      >
        {label}
        {hint && quiet && !hideLabel && (
          <>
            {' '}
            <Info of={label}>{hint}</Info>
          </>
        )}
      </legend>
      {field && !hideLabel && <AssumedMark field={field} />}
      <div
        className={`${inactive ? 'pointer-events-none opacity-50' : ''} ${
          isCards
            ? `grid grid-cols-1 gap-2 ${COLS[columns]}`
            : `inline-flex w-fit divide-x divide-slate-300 overflow-hidden rounded-sm border border-slate-300 bg-white dark:divide-slate-700 dark:border-slate-700 dark:bg-slate-950 ${size === 'sm' ? 'max-w-full flex-nowrap overflow-x-auto!' : 'flex-wrap'}`
        }`}
      >
        {options.map((opt) => {
          const checked = opt.value === value;
          return (
            <label
              key={opt.value}
              className={`relative ${opt.disabled ? 'cursor-not-allowed' : 'cursor-pointer'}`}
            >
              <input
                type="radio"
                name={name}
                value={opt.value}
                checked={checked}
                disabled={opt.disabled}
                onChange={() => onChange(opt.value)}
                aria-label={opt.ariaLabel ?? opt.label}
                className="peer sr-only"
              />
              {isCards ? (
                <span
                  className={`flex h-full ${opt.picture ? 'items-center gap-3 sm:flex-col sm:items-stretch sm:gap-1' : ''} rounded-sm border px-3.5 py-3 transition-colors peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-accent-500 ${
                    checked
                      ? `border-accent-500 ${ACTIVE}`
                      : opt.disabled
                        ? 'border-dashed border-slate-300 text-slate-500 dark:border-slate-700 dark:text-slate-400'
                        : 'border-slate-300 hover:border-slate-400 dark:border-slate-700 dark:hover:border-slate-600'
                  }`}
                >
                  {opt.picture && <Picture of={opt.picture} />}
                  <span
                    className={
                      opt.picture
                        ? 'flex min-w-0 flex-col gap-1'
                        : 'flex min-w-0 flex-1 flex-col gap-1'
                    }
                  >
                    <span
                      className={`flex flex-wrap items-center gap-x-2 gap-y-1 text-sm font-medium ${opt.picture ? 'sm:justify-center sm:pt-1 sm:text-center' : ''}`}
                    >
                      {/* A long label breaks beside its icon, not below it. */}
                      <span className="flex min-w-0 items-start gap-2 [&>svg]:mt-0.5 [&>svg]:shrink-0">
                        {opt.icon}
                        {/* A long word breaks, too: it must not run into the sign beside it. */}
                        <span className="min-w-0 wrap-break-word hyphens-auto [hyphenate-limit-chars:14_6_6]">
                          {opt.label}
                        </span>
                        {opt.description && (quiet || opt.picture) && !short && (
                          <Info of={opt.label}>{opt.description}</Info>
                        )}
                      </span>
                      {opt.badge && (
                        <span className="rounded bg-emerald-500/15 px-1.5 py-0.5 text-[11px] font-semibold tracking-wide text-emerald-800 uppercase dark:text-emerald-300">
                          {opt.badge}
                        </span>
                      )}
                    </span>
                    {opt.line && !short && (
                      <span className="text-xs text-slate-600 sm:text-center dark:text-slate-400">
                        {opt.line}
                      </span>
                    )}
                    {opt.description && !quiet && !opt.picture && !short && (
                      <span className="text-xs text-slate-600 dark:text-slate-400">
                        {opt.description}
                      </span>
                    )}
                  </span>
                </span>
              ) : (
                <span
                  lang={opt.lang}
                  className={`flex items-center transition-colors ${size === 'sm' ? 'h-6 px-2 text-xs' : 'h-8 px-3 text-sm'} whitespace-nowrap ${mono ? 'font-mono' : ''} peer-focus-visible:outline-2 peer-focus-visible:-outline-offset-2 peer-focus-visible:outline-accent-500 ${
                    checked
                      ? `font-medium inset-ring inset-ring-accent-500 ${ACTIVE}`
                      : opt.disabled
                        ? 'text-slate-500 opacity-70'
                        : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800/60 dark:hover:text-slate-100'
                  }`}
                >
                  {opt.label}
                </span>
              )}
            </label>
          );
        })}
      </div>
      {inactive && <InactiveNote text={inactive} />}
      {hint && (!quiet || hideLabel) && (
        <p className="text-xs text-slate-600 dark:text-slate-400">{hint}</p>
      )}
    </fieldset>
  );
}
