// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { CircleHelp } from 'lucide-react';
import { assumedAt } from '../../engine/confirm.ts';
import { useT } from '../../i18n/index.ts';
import type { ProjectConfig } from '../../model/schema.ts';
import { useProject } from '../../store/projectStore.ts';

let cache: { config: ProjectConfig; marks: ReturnType<typeof assumedAt> } | null = null;
/** Once per change of the project, as every field asks. */
function marksFor(config: ProjectConfig) {
  if (cache?.config !== config) cache = { config, marks: assumedAt(config) };
  return cache.marks;
}

/**
 * The opposite of “From server”: no read tells it, so the value is what StrataProx assumes until
 * somebody says that it is right.
 */
export function AssumedMark({ field }: { field: string }) {
  const t = useT().wizard.serverMark;
  const open = useProject((s) => marksFor(s.config).get(field));
  const answer = useProject((s) => s.answerQuestion);
  if (!open) return null;
  return (
    <span className="inline-flex flex-wrap items-center gap-x-2">
      <span
        title={t.assumedTitle}
        className="inline-flex items-center gap-1 rounded-sm border border-dashed border-slate-400 px-2 py-0.5 text-xs font-medium text-slate-700 dark:border-slate-500 dark:text-slate-300"
      >
        <CircleHelp className="h-3 w-3" aria-hidden />
        {t.assumed}
      </span>
      {open.answer && (
        <button
          type="button"
          onClick={() => answer(open.id, open.answer!)}
          className="cursor-pointer text-xs font-medium text-accent-700 underline underline-offset-2 focus-visible:outline-2 focus-visible:outline-accent-500 dark:text-accent-400"
        >
          {t.right}
        </button>
      )}
    </span>
  );
}
