import { createContext, useContext, useMemo } from 'react';
import { runningState } from '../lib/operation.ts';
import type { ProjectConfig, ProjectData } from '../model/schema.ts';
import { useProject } from './projectStore.ts';

/**
 * The page is about the cluster as it runs: with an open change, the project itself holds the
 * target, which nobody has built yet. Where this is on, the hooks for the plan, the network and
 * the design check go by the cluster before it.
 */
export const AsItRuns = createContext(false);

/** The design a page is about, with the reads of its servers in the same order. */
export function useShown(given?: boolean): {
  config: ProjectConfig;
  servers: ProjectData['servers'];
} {
  const page = useContext(AsItRuns);
  const running = given ?? page;
  const config = useProject((s) => s.config);
  const servers = useProject((s) => s.servers);
  const change = useProject((s) => s.change);
  const asRuns = useProject((s) => s.asRuns);
  return useMemo(
    () =>
      running && (change || asRuns)
        ? runningState({ config, servers, change, asRuns })
        : { config, servers },
    [running, config, servers, change, asRuns],
  );
}
