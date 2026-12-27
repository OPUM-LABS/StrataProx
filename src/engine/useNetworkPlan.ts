import { useMemo } from 'react';
import { useLocale } from '../i18n/index.ts';
import { useShown } from '../store/asItRuns.ts';
import { planNetwork, type NetworkPlan } from './networkGenerator.ts';

/**
 * Network plan of the current project; its notes are in the UI language. `running`: of the cluster
 * as it runs, not of the target of an open change; without it, as the page is (store/asItRuns.ts).
 */
export function useNetworkPlan(running?: boolean): NetworkPlan {
  const { config } = useShown(running);
  const locale = useLocale();
  return useMemo(() => planNetwork(config, undefined, locale), [config, locale]);
}
