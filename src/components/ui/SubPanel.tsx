// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import type { ReactNode } from 'react';
import { More } from './Info.tsx';
import { useQuiet } from './short.ts';

interface SubPanelProps {
  /** The choice this panel belongs to, e.g. the selected storage card. */
  title: string;
  /** Right-aligned metadata of the choice: requirements and consequences. */
  meta?: ReactNode;
  children?: ReactNode;
  field?: string;
}

/**
 * The options that belong to one choice, as one bounded panel under it: a header row (the
 * choice and its metadata), then rows of controls split by hairlines. Only a thin line, so
 * the frame of the section around it stays the stronger one.
 */
export function SubPanel({ title, meta, children, field }: SubPanelProps) {
  return (
    <div
      data-field={field}
      className="bg-white dark:bg-slate-900 rounded-sm border border-slate-200 dark:border-slate-800"
    >
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1.5 px-4 py-2.5">
        <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">{title}</h3>
        {meta}
      </div>
      {children && (
        <div className="divide-y divide-slate-200 border-t border-slate-200 dark:divide-slate-800 dark:border-slate-800">
          {children}
        </div>
      )}
    </div>
  );
}

interface PanelRowProps {
  /** Columns once the panel is wide enough; controls start on one baseline. */
  cols?: 1 | 2 | 3;
  /** One muted line under the row instead of hints under each control. */
  note?: ReactNode;
  /** The line is an answer, not an explanation: it stays in sight. */
  always?: boolean;
  /** Directly in a section, which has its own padding. */
  bare?: boolean;
  children: ReactNode;
}

/** By the panel's own width, not the window's: the wizard column is narrow beside the sidebars. */
const COLS = { 1: '', 2: '@lg:grid-cols-2', 3: '@lg:grid-cols-2 @3xl:grid-cols-3' };

/** One row of a sub-panel. */
export function PanelRow({ cols = 2, note, always, bare, children }: PanelRowProps) {
  const quiet = useQuiet(always);
  return (
    <div className={`@container flex flex-col gap-2.5 ${bare ? '' : 'px-4 py-3.5'}`}>
      <div className={`grid grid-cols-1 items-start gap-x-6 gap-y-4 ${COLS[cols]}`}>{children}</div>
      {note &&
        (quiet ? (
          <More>{note}</More>
        ) : (
          <p className="text-xs text-slate-600 dark:text-slate-400">{note}</p>
        ))}
    </div>
  );
}
