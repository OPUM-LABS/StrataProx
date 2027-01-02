// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import {
  CircleCheck,
  CircleDashed,
  CircleHelp,
  EqualNot,
  ListTodo,
  PencilLine,
  Trash2,
  type LucideIcon,
} from 'lucide-react';
import type { GuestStatus } from '../../engine/guestStatus.ts';
import { useT } from '../../i18n/index.ts';

const amber = 'text-amber-800 dark:text-amber-300';
const muted = 'text-slate-600 dark:text-slate-400';
const LOOK: Record<GuestStatus, { icon: LucideIcon; className: string }> = {
  gone: { icon: Trash2, className: amber },
  different: { icon: EqualNot, className: amber },
  incomplete: { icon: ListTodo, className: amber },
  unread: { icon: CircleHelp, className: muted },
  planned: { icon: CircleDashed, className: 'text-slate-900 dark:text-slate-100' },
  draft: { icon: PencilLine, className: muted },
  matches: { icon: CircleCheck, className: 'text-emerald-800 dark:text-emerald-300' },
};

/** Where a guest stands, as an icon and a word. */
export function GuestStatusTag({ status, name }: { status: GuestStatus; name?: string }) {
  const t = useT().guests.status;
  const { icon: Icon, className } = LOOK[status];
  return (
    <span
      className={`inline-flex items-center gap-1.5 text-xs font-medium whitespace-nowrap ${className}`}
    >
      <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden />
      {name ?? t.name[status]}
    </span>
  );
}
