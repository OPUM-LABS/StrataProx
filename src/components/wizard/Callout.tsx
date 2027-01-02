// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { Info } from 'lucide-react';
import type { ReactNode } from 'react';

/** Neutral explanatory note inside a step (not a validation finding). */
export function Callout({ children }: { children: ReactNode }) {
  return (
    <div className="flex gap-2.5 rounded-lg border border-blue-200 bg-blue-50 px-3.5 py-2.5 text-xs text-blue-900 dark:border-blue-900 dark:bg-blue-950/40 dark:text-blue-200">
      <Info className="mt-px h-3.5 w-3.5 shrink-0 text-blue-600 dark:text-blue-400" aria-hidden />
      <div>{children}</div>
    </div>
  );
}
