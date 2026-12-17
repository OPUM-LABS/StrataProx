import { useMemo } from 'react';
import { useProject } from '../store/projectStore.ts';
import { planNetwork, type NetworkPlan } from './networkGenerator.ts';

export function useNetworkPlan(): NetworkPlan {
  const config = useProject((s) => s.config);
  return useMemo(() => planNetwork(config), [config]);
}
