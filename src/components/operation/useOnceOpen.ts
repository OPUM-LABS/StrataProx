// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { useMemo } from 'react';
import { isDone, type PlanStep } from '../../engine/deploymentPlan.ts';
import { useDeploymentPlan } from '../../engine/useDeploymentPlan.ts';
import { onceSteps } from '../../lib/handover.ts';
import { useProject } from '../../store/projectStore.ts';

/** What is to be done once after the setup of a cluster in use, and nobody has done. */
export function useOnceOpen(): PlanStep[] {
  const plan = useDeploymentPlan();
  const ticks = useProject((s) => s.checklistState);
  const used = useProject((s) => s.deployed?.complete === true || s.config.meta.running === true);
  return useMemo(
    () => (used ? onceSteps(plan).filter((s) => !isDone(ticks, s.key)) : []),
    [used, plan, ticks],
  );
}
