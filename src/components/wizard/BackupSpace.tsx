// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import type { ReactNode } from 'react';
import { useT } from '../../i18n/index.ts';
import { More } from '../ui/Info.tsx';

interface BackupSpaceProps {
  /** What the kept backups usually need; null = unknown. */
  needTb: number | null;
  /** What the target has; 0 = not given. */
  hasTb: number;
  /** Nothing is ever deleted there. */
  endless?: boolean;
  /** How full it is now, as a server told it. */
  now?: { usedTb: number; totalTb: number; text: string } | null;
  /** How the need is reckoned. */
  why?: ReactNode;
  tb: (n: number) => string;
}

/** A target as one bar: what the backups need of it, or how full it is where somebody told it. */
export function BackupSpace({ needTb, hasTb, endless, now, why, tb }: BackupSpaceProps) {
  const n = useT().backups.need;
  const part = now
    ? now.usedTb / now.totalTb
    : needTb !== null && hasTb > 0
      ? needTb / hasTb
      : null;
  const state = part === null || part <= 0.8 ? 'ok' : part <= 1 ? 'tight' : 'full';
  // The need holds 20 % free already, so for it only the size itself is a limit.
  const shown = !now && state === 'tight' ? 'ok' : state;
  const FILL = { ok: 'bg-emerald-600', tight: 'bg-amber-500', full: 'bg-red-600' };
  const text = endless
    ? n.endless
    : needTb === null
      ? hasTb > 0
        ? `${n.onlySize(tb(hasTb))}. ${n.unknown}`
        : n.unknown
      : hasTb > 0
        ? n.ofSize(tb(needTb), tb(hasTb))
        : n.noSize(tb(needTb));
  const over = needTb !== null && hasTb > 0 && needTb > hasTb;
  return (
    <div className="flex flex-col gap-1.5">
      {part !== null && (
        // The numbers below say the same.
        <div aria-hidden className="h-3 overflow-hidden rounded-xs bg-slate-200 dark:bg-slate-700">
          <div
            className={`h-full ${FILL[shown]}`}
            style={{ width: `${Math.min(100, part * 100).toFixed(1)}%` }}
          />
        </div>
      )}
      {now && <p className="text-[13px]">{now.text}</p>}
      <p className="flex flex-wrap items-baseline gap-x-3 gap-y-1 text-[13px]">
        <span
          className={
            over || endless
              ? 'font-medium text-amber-800 dark:text-amber-300'
              : needTb === null
                ? 'text-slate-600 dark:text-slate-400'
                : ''
          }
        >
          {text}
        </span>
        {why && <More>{why}</More>}
      </p>
    </div>
  );
}
