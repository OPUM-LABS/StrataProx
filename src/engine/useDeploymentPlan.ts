import { useMemo } from 'react';
import { useLocale } from '../i18n/index.ts';
import { useDeployMode } from '../lib/deployMode.ts';
import { useShown } from '../store/asItRuns.ts';
import { buildDeploymentPlan, type DeploymentPlan } from './deploymentPlan.ts';
import { useNetworkPlan } from './useNetworkPlan.ts';

/**
 * Deployment plan of the current project, in the UI language; where the service sets up the
 * servers, with its ISO. `running` as for the network plan.
 */
export function useDeploymentPlan(running?: boolean): DeploymentPlan {
  const { config, servers } = useShown(running);
  const plan = useNetworkPlan(running);
  const locale = useLocale();
  const serviceIso = useDeployMode() === 'app' && !config.meta.running;
  return useMemo(
    () => buildDeploymentPlan(config, plan, locale, servers, serviceIso),
    [config, plan, locale, servers, serviceIso],
  );
}
