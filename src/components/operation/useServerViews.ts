import { useMemo } from 'react';
import { serverViews, type ServerView } from '../../engine/serverView.ts';
import { useLocale } from '../../i18n/index.ts';
import { runningState } from '../../lib/operation.ts';
import { useProject } from '../../store/projectStore.ts';

/** The cluster as it runs, server by server. */
export function useServerViews(): ServerView[] {
  const config = useProject((s) => s.config);
  const servers = useProject((s) => s.servers);
  const change = useProject((s) => s.change);
  const asRuns = useProject((s) => s.asRuns);
  const locale = useLocale();
  return useMemo(() => {
    const now = runningState({ config, servers, change, asRuns });
    return serverViews(now.config, now.servers, locale);
  }, [config, servers, change, asRuns, locale]);
}
