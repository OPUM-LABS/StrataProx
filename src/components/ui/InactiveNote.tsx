// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { CircleSlash } from 'lucide-react';

/** Why an option does nothing with the current choices: one muted line under it. */
export function InactiveNote({ id, text }: { id?: string; text: string }) {
  return (
    <p id={id} className="flex items-start gap-1.5 text-xs text-slate-600 dark:text-slate-400">
      <CircleSlash aria-hidden className="mt-px h-3.5 w-3.5 shrink-0" />
      <span>{text}</span>
    </p>
  );
}
