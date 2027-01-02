// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { customerNameOf } from '../lib/paperCustomer.ts';
import { useAccess } from '../store/access.ts';
import { useLibraryIndex } from '../store/projectLibrary.ts';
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
  const { activeId } = useLibraryIndex();
  const whose = customerNameOf(activeId, useAccess());
  return useMemo(
    () => buildDeploymentPlan(config, plan, locale, servers, serviceIso, whose),
    [config, plan, locale, servers, serviceIso, whose],
  );
}
