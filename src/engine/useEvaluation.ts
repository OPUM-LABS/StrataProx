// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { useMemo } from 'react';
import { useLocale } from '../i18n/index.ts';
import { useShown } from '../store/asItRuns.ts';
import { useProject } from '../store/projectStore.ts';
import type { ProjectConfig } from '../model/schema.ts';
import { checkOf } from './designCheck.ts';
import type { Evaluation } from './rulesEngine.ts';

/** Live rule-engine result for the current project, in the UI language (recomputed only when inputs change). */
export function useEvaluation(
  /** Another state than the open project's, e.g. the cluster before an open change. */
  other?: ProjectConfig,
  /** The cluster as it runs, as for the network plan. */
  running?: boolean,
): Evaluation {
  const shown = useShown(running);
  const deployed = useProject((s) => s.deployed);
  const restoreTests = useProject((s) => s.restoreTests);
  const riskAcceptances = useProject((s) => s.riskAcceptances);
  const moves = useProject((s) => s.moves);
  const change = useProject((s) => s.change);
  const asRuns = useProject((s) => s.asRuns);
  const locale = useLocale();
  return useMemo(
    () =>
      checkOf(
        {
          ...{ ...shown, deployed, restoreTests, riskAcceptances, moves, change, asRuns },
          ...(other && { config: other, target: shown.config }),
        },
        locale,
      ),
    [shown, other, deployed, restoreTests, riskAcceptances, moves, change, asRuns, locale],
  );
}
