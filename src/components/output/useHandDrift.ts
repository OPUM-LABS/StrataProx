// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { useMemo } from 'react';
import { useDeploymentPlan } from '../../engine/useDeploymentPlan.ts';
import { handScripts, toRunAgain, type HandScript } from '../../lib/handDrift.ts';
import { isInUse } from '../../lib/inUse.ts';
import { useProject } from '../../store/projectStore.ts';

const NONE: HandScript[] = [];

/** By hand: the scripts the design has changed since they ran; none once the deployment has ended. */
export function useHandDrift(): HandScript[] {
  const plan = useDeploymentPlan(false);
  const config = useProject((s) => s.config);
  const ranWith = useProject((s) => s.ranWith);
  const over = useProject((s) => isInUse(s) || !!s.change || !!s.preparing);
  return useMemo(
    () => (over || !ranWith ? NONE : toRunAgain(handScripts(plan), config, ranWith)),
    [over, plan, config, ranWith],
  );
}
