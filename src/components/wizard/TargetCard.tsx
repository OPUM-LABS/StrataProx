// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { Trash2 } from 'lucide-react';
import type { ReactNode } from 'react';
import { useT } from '../../i18n/index.ts';
import { Button } from '../ui/Button.tsx';

interface TargetCardProps {
  name: string;
  /** What it is, when the name does not say it. */
  what?: string;
  meta?: ReactNode;
  /** Its space, or a line about it. */
  top?: ReactNode;
  field?: string;
  onRemove: () => void;
  /** Rows of settings. */
  children?: ReactNode;
}

/** One place the backups go to. */
export function TargetCard({ name, what, meta, top, field, onRemove, children }: TargetCardProps) {
  const t = useT().backups;
  return (
    <article
      data-field={field}
      data-target={name}
      aria-label={name}
      className="rounded-sm border border-slate-300 bg-white dark:border-slate-700 dark:bg-slate-900"
    >
      <header className="flex flex-wrap items-center gap-x-3 gap-y-1.5 px-4 pt-3 pb-1">
        <h3 className="text-base font-semibold">{name}</h3>
        {what && <span className="text-sm text-slate-700 dark:text-slate-300">{what}</span>}
        <span className="ml-auto flex items-center gap-2">
          {meta}
          <Button
            variant="danger"
            className="px-1.5! py-1.5!"
            icon={<Trash2 className="h-4 w-4" aria-hidden />}
            aria-label={t.remove(name)}
            title={t.remove(name)}
            onClick={onRemove}
          />
        </span>
      </header>
      {top && <div className="px-4 pb-3.5">{top}</div>}
      {children && (
        <div className="divide-y divide-slate-200 border-t border-slate-200 dark:divide-slate-800 dark:border-slate-800">
          {children}
        </div>
      )}
    </article>
  );
}
