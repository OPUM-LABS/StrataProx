// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { Pencil, Trash2 } from 'lucide-react';
import type { ReactNode } from 'react';
import { useT } from '../../i18n/index.ts';
import { Button } from '../ui/Button.tsx';
import { Unfold } from '../ui/Unfold.tsx';

interface ListRowProps {
  /** Whom or what the row is about, for the names of its buttons. */
  of: string;
  open?: boolean;
  onOpen?: () => void;
  onRemove?: () => void;
  /** The cells. */
  children: ReactNode;
  /** The settings, below the row while it is open. */
  editor?: ReactNode;
}

/** A row of a list with its settings behind “Change”. */
export function ListRow({ of, open, onOpen, onRemove, children, editor }: ListRowProps) {
  const a = useT().admin;
  return (
    <li>
      <div className="flex items-center gap-3 px-4 py-2.5">
        <div className="flex min-w-0 flex-1 flex-wrap items-center gap-x-4 gap-y-1 text-sm">
          {children}
        </div>
        <span className="flex shrink-0 items-center gap-1">
          {onOpen && (
            <Button
              variant="ghost"
              className="px-2! py-1!"
              icon={<Pencil className="h-3.5 w-3.5" aria-hidden />}
              aria-expanded={open}
              aria-label={a.changeAria(of)}
              onClick={onOpen}
            >
              <span className="max-sm:sr-only">{open ? a.done : a.change}</span>
            </Button>
          )}
          {onRemove && (
            <Button
              variant="danger"
              className="px-1.5! py-1.5!"
              icon={<Trash2 className="h-4 w-4" aria-hidden />}
              aria-label={a.removeAria(of)}
              title={a.removeAria(of)}
              onClick={onRemove}
            />
          )}
        </span>
      </div>
      {editor && (
        <Unfold
          open={open === true}
          className="divide-y divide-slate-200 border-t border-slate-200 bg-slate-50 dark:divide-slate-800 dark:border-slate-800 dark:bg-slate-950/40"
        >
          {editor}
        </Unfold>
      )}
    </li>
  );
}
