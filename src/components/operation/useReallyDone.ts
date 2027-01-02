// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { taskAgainst } from '../../engine/taskAgainst.ts';
import { useLocale, useT } from '../../i18n/index.ts';
import { pickProjectData, projectStore } from '../../store/projectStore.ts';

/** Asks where the last read speaks against a task that is about to be ticked as in order. */
export function useReallyDone(): (stepId: string) => boolean {
  const ask = useT().output.operation.task.reallyDone;
  const locale = useLocale();
  return (stepId) => {
    const found = taskAgainst(stepId, pickProjectData(projectStore.getState()), Date.now(), locale);
    return (
      found.length === 0 ||
      window.confirm([ask, ...found.slice(0, 8).map((x) => `• ${x}`)].join('\n'))
    );
  };
}
