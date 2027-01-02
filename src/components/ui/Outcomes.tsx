// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

export type OutcomeTone = 'good' | 'warn' | 'neutral';

export interface Outcome {
  tone: OutcomeTone;
  text: string;
}

const TONE: Record<OutcomeTone, string> = {
  good: 'bg-emerald-500/12 text-emerald-800 dark:text-emerald-300',
  warn: 'bg-amber-500/15 text-amber-800 dark:text-amber-300',
  neutral: 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300',
};

/** What an answer leads to, as short chips next to the control (no explanations). */
export function Outcomes({ items }: { items: Outcome[] }) {
  if (items.length === 0) return null;
  return (
    <ul className="flex flex-wrap gap-1.5" aria-live="polite">
      {items.map((o) => (
        <li key={o.text} className={`rounded-sm px-2.5 py-0.5 text-xs font-medium ${TONE[o.tone]}`}>
          {o.text}
        </li>
      ))}
    </ul>
  );
}

const META_TONE: Record<OutcomeTone, string> = {
  good: 'text-emerald-800 dark:text-emerald-300',
  warn: 'text-amber-800 dark:text-amber-300',
  neutral: 'text-slate-600 dark:text-slate-400',
};

/** The same outcomes as compact, muted metadata tags, e.g. in a sub-panel's header row. */
export function OutcomeTags({ items }: { items: Outcome[] }) {
  if (items.length === 0) return null;
  return (
    <ul className="ml-auto flex flex-wrap justify-end gap-1.5" aria-live="polite">
      {items.map((o) => (
        <li
          key={o.text}
          className={`rounded-sm border border-slate-200 px-1.5 py-0.5 text-xs leading-4 dark:border-slate-700 ${META_TONE[o.tone]}`}
        >
          {o.text}
        </li>
      ))}
    </ul>
  );
}
