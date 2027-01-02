// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { useContext, useMemo } from 'react';
import { useEvaluation } from '../../engine/useEvaluation.ts';
import { AsItRuns, useShown } from '../../store/asItRuns.ts';
import { useProject } from '../../store/projectStore.ts';
import { openItems, type OpenItem } from '../../engine/openItems.ts';

/** What is still open in the design of the current project. */
export function useOpenItems(): OpenItem[] {
  const { config, servers } = useShown();
  const page = useContext(AsItRuns);
  const { findings } = useEvaluation();
  // It was built like that: nothing of the plan is open any more.
  const built = useProject((s) => s.deployed?.complete === true && (page || !s.change));
  return useMemo(
    () => (built ? [] : openItems(config, findings, Object.keys(servers).length)),
    [built, config, findings, servers],
  );
}
