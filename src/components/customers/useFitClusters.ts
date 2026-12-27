import { useMemo } from 'react';
import { guestIdsOf, type FitCluster } from '../../engine/clusterFit.ts';
import { isCompared, type FitLink } from '../../lib/customerFit.ts';
import { useAccess, type Access } from '../../store/access.ts';
import { isEmptyProject } from '../../store/newProject.ts';
import { projectLibrary, useLibraryIndex } from '../../store/projectLibrary.ts';
import { pickProjectData, projectStore } from '../../store/projectStore.ts';

/** The clusters of a customer that are compared, without the project `but`. */
export function fitClusters(
  access: Access,
  projects: readonly { id: string; name: string }[],
  activeId: string,
  customer: string,
  but?: string,
): FitCluster[] {
  const fit = access.customers.find((c) => c.id === customer)?.fit;
  return projects.flatMap(({ id, name }): FitCluster[] => {
    if (id === but || access.projects[id]?.customer !== customer) return [];
    if (!isCompared(fit, customer, id)) return [];
    const active = id === activeId;
    const data = active ? pickProjectData(projectStore.getState()) : projectLibrary().read(id);
    // The state before a change is no cluster of its own.
    if (!data || isEmptyProject(data) || data.config.meta.kept !== undefined) return [];
    return [{ id, name, config: data.config, guestIds: guestIdsOf(data) }];
  });
}

/** The other clusters of a customer, for a design that must not meet them; '' = of nobody. */
export function useOtherClusters(
  customer: string,
  but?: string,
): { others: FitCluster[]; link: FitLink | null } {
  const access = useAccess();
  const index = useLibraryIndex();
  return useMemo(
    () => ({
      others: customer ? fitClusters(access, index.projects, index.activeId, customer, but) : [],
      link: access.customers.find((c) => c.id === customer)?.fit?.link ?? null,
    }),
    [access, index, customer, but],
  );
}
