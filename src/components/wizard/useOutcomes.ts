import { useMemo } from 'react';
import { useNetworkPlan } from '../../engine/useNetworkPlan.ts';
import { useT } from '../../i18n/index.ts';
import { useProject } from '../../store/projectStore.ts';
import { advancedSummaries, railSummaries, stepOutcomes } from './outcomes.ts';

/** Outcome chips, rail lines and Advanced summaries for the current project and language. */
export function useOutcomes() {
  const config = useProject((s) => s.config);
  const plan = useNetworkPlan();
  const t = useT();
  return useMemo(
    () => ({
      outcomes: stepOutcomes(config, plan, t),
      rail: railSummaries(config, plan, t),
      advanced: advancedSummaries(config, t),
    }),
    [config, plan, t],
  );
}
