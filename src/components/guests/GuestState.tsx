// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { CircleHelp, Play, Square, TriangleAlert } from 'lucide-react';
import type { GuestCheck } from '../../engine/guestCompare.ts';
import { useT } from '../../i18n/index.ts';

const STATE = {
  running: { icon: Play, className: 'text-emerald-700 dark:text-emerald-400' },
  stopped: { icon: Square, className: 'text-slate-600 dark:text-slate-400' },
  different: { icon: TriangleAlert, className: 'text-amber-800 dark:text-amber-300' },
  missing: { icon: CircleHelp, className: 'text-slate-600 dark:text-slate-400' },
} as const;

/** Where the guest really is, and what differs from the project. */
export function GuestState({ check, complete }: { check: GuestCheck; complete: boolean }) {
  const t = useT().guests.check;
  const { icon: Icon, className } =
    STATE[check.state !== 'created' ? check.state : check.live?.running ? 'running' : 'stopped'];
  return (
    <div className={`text-xs ${className}`}>
      <p className="flex items-center gap-1.5 font-medium">
        <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden />
        {check.live
          ? t.state[check.state === 'different' ? 'different' : 'created'](
              check.live.node,
              check.live.running ? t.running : t.stopped,
            )
          : complete
            ? t.state.missing
            : t.state.unread}
      </p>
      {check.differences.map((d) => (
        <p key={d} className="mt-0.5 pl-5">
          {d}
        </p>
      ))}
      {check.tagCommand && (
        <p className="mt-0.5 pl-5 break-words text-slate-600 dark:text-slate-400">{t.tag}</p>
      )}
    </div>
  );
}
