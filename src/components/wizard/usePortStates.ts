// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { useMemo } from 'react';
import { portStates, type PortStates } from '../../engine/portStates.ts';
import { useNetworkPlan } from '../../engine/useNetworkPlan.ts';
import { isInUse } from '../../lib/inUse.ts';
import { currentReads } from '../../model/serverFacts.ts';
import { useProject } from '../../store/projectStore.ts';

/** Whether the page shows a cluster as it runs. With an open change, it is what is to come. */
export const useAsItRuns = (): boolean =>
  useProject((s) => isInUse(s) && !s.change && Object.keys(currentReads(s.servers)).length > 0);

/** Whether the ports have a link, as last read, for a cluster in use; null = nothing tells it. */
export function usePortStates(): PortStates | null {
  const config = useProject((s) => s.config);
  const servers = useProject((s) => s.servers);
  const plan = useNetworkPlan();
  const runs = useAsItRuns();
  return useMemo(() => (runs ? portStates(config, plan, servers) : null), [runs, config, plan, servers]); // prettier-ignore
}
