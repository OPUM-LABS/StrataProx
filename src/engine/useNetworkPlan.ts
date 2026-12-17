import { useMemo } from 'react';
import { useLocale } from '../i18n/index.ts';
import { useProject } from '../store/projectStore.ts';
import { planNetwork, type NetworkPlan } from './networkGenerator.ts';

/** Network plan of the current project; its notes are in the UI language. */
export function useNetworkPlan(): NetworkPlan {
  const config = useProject((s) => s.config);
  const locale = useLocale();
  return useMemo(() => planNetwork(config, undefined, locale), [config, locale]);
}
