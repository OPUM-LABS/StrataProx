// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { useMemo } from 'react';
import { notThere } from '../../engine/notThere.ts';
import { useNetworkPlan } from '../../engine/useNetworkPlan.ts';
import { isInUse } from '../../lib/inUse.ts';
import { useProject } from '../../store/projectStore.ts';

/** Bridges and storages of the design no server has. During a change nobody expects them there. */
export function useNotThere() {
  const config = useProject((s) => s.config);
  const servers = useProject((s) => s.servers);
  const runs = useProject((s) => isInUse(s) && !s.change);
  const plan = useNetworkPlan();
  return useMemo(() => notThere(config, plan, runs ? servers : {}), [config, plan, servers, runs]);
}
