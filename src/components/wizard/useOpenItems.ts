import { useMemo } from 'react';
import { useEvaluation } from '../../engine/useEvaluation.ts';
import { useProject } from '../../store/projectStore.ts';
import { openItems, type OpenItem } from '../../engine/openItems.ts';

/** What is still open in the design of the current project. */
export function useOpenItems(): OpenItem[] {
  const config = useProject((s) => s.config);
  const servers = useProject((s) => s.servers);
  const { findings } = useEvaluation();
  return useMemo(
    () => openItems(config, findings, Object.keys(servers).length),
    [config, findings, servers],
  );
}
