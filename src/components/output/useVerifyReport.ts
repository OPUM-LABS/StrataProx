import { useMemo } from 'react';
import { useNetworkPlan } from '../../engine/useNetworkPlan.ts';
import { verifyServers, type VerifyReport } from '../../engine/verifyServers.ts';
import { useLocale } from '../../i18n/index.ts';
import { useProject } from '../../store/projectStore.ts';

/** What the last reads of the servers say about the plan. */
export function useVerifyReport(): VerifyReport {
  const locale = useLocale();
  const config = useProject((s) => s.config);
  const servers = useProject((s) => s.servers);
  const network = useNetworkPlan();
  return useMemo(
    () => verifyServers(config, network, servers, locale),
    [config, network, servers, locale],
  );
}
