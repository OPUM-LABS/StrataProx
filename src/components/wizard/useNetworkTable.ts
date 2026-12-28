import { useMemo } from 'react';
import { networkTable } from '../../engine/networkTable.ts';
import { useNetworkPlan } from '../../engine/useNetworkPlan.ts';
import { useLocale } from '../../i18n/index.ts';
import { isInUse } from '../../lib/inUse.ts';
import { currentReads } from '../../model/serverFacts.ts';
import { useProject } from '../../store/projectStore.ts';

/** Whether the page shows a cluster as it runs. With an open change, it is what is to come. */
export const useAsItRuns = (): boolean =>
  useProject((s) => isInUse(s) && !s.change && Object.keys(currentReads(s.servers)).length > 0);

/** The networks as the last read found them, for a cluster in use; null = the design is edited. */
export function useNetworkTable() {
  const config = useProject((s) => s.config);
  const servers = useProject((s) => s.servers);
  const plan = useNetworkPlan();
  const locale = useLocale();
  const runs = useAsItRuns();
  return useMemo(
    () => (runs ? networkTable(config, plan, servers, locale) : null),
    [runs, config, plan, servers, locale],
  );
}
