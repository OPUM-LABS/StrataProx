// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { Check, Undo2 } from 'lucide-react';
import { useT } from '../../i18n/index.ts';
import { tellUndone } from '../../lib/undone.ts';
import { designHistory, useDesignHistory } from '../../store/useDesignHistory.ts';
import { useProject } from '../../store/projectStore.ts';
import { Button } from '../ui/Button.tsx';
import { setFixed, useFixed } from './fixed.ts';

/** What was just solved, with the way back; gone with the next edit of anything else. */
export function FixedNote() {
  const t = useT().health.fix;
  const fixed = useFixed();
  const config = useProject((s) => s.config);
  const solve = useProject((s) => s.solve);
  const { undo } = useDesignHistory();
  if (!fixed || fixed.after !== config) return null;
  return (
    <div
      role="status"
      className="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-lg border border-emerald-600/50 bg-emerald-500/10 px-3 py-2 text-sm"
    >
      <Check className="h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" aria-hidden />
      <span className="min-w-0 flex-1 basis-40">{t.done(fixed.title)}</span>
      <Button
        icon={<Undo2 className="h-4 w-4" aria-hidden />}
        onClick={() => {
          // The same step back as at the top, so that both ways lead to the same place.
          if (undo) {
            designHistory.undo();
            tellUndone();
          } else solve(fixed.before, null);
          setFixed(null);
        }}
      >
        {t.undo}
      </Button>
    </div>
  );
}
