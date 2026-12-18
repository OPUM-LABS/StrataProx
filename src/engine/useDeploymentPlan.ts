import { useMemo } from 'react';
import { useLocale } from '../i18n/index.ts';
import { useProject } from '../store/projectStore.ts';
import { buildDeploymentPlan, type DeploymentPlan } from './deploymentPlan.ts';
import { useNetworkPlan } from './useNetworkPlan.ts';

/** Deployment plan of the current project, in the UI language. */
export function useDeploymentPlan(): DeploymentPlan {
  const config = useProject((s) => s.config);
  const plan = useNetworkPlan();
  const locale = useLocale();
  const servers = useProject((s) => s.servers);
  return useMemo(
    () => buildDeploymentPlan(config, plan, locale, servers),
    [config, plan, locale, servers],
  );
}
