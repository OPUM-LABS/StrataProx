// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { useCallback, useEffect, useState } from 'react';
import { canDeploy } from '../../lib/service.ts';
import { deployments } from '../../lib/serviceApi.ts';
import type { DeploymentSummary } from '../../lib/serviceTypes.ts';

/** The open deployments of every project, and a way to look again. */
export function useDeployments(): [DeploymentSummary[], () => void] {
  const [list, setList] = useState<DeploymentSummary[]>([]);
  const [looked, setLooked] = useState(0);
  useEffect(() => {
    if (!canDeploy) return;
    let gone = false;
    deployments().then(
      (next) => !gone && setList(next),
      () => undefined,
    );
    return () => {
      gone = true;
    };
  }, [looked]);
  return [list, useCallback(() => setLooked((n) => n + 1), [])];
}
