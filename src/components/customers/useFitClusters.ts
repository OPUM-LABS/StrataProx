// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { useMemo } from 'react';
import { guestIdsOf, type FitCluster } from '../../engine/clusterFit.ts';
import { isCompared, type FitLink } from '../../lib/customerFit.ts';
import type { OtherCluster } from '../../engine/clusterMove.ts';
import { rightOf, useAccess, type Access } from '../../store/access.ts';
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
  /** Also those nobody compares, such as one's own. */
  every = false,
): FitCluster[] {
  const fit = access.customers.find((c) => c.id === customer)?.fit;
  return projects.flatMap(({ id, name }): FitCluster[] => {
    if (id === but || access.projects[id]?.customer !== customer) return [];
    if (!every && !isCompared(fit, customer, id)) return [];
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

/** Every cluster of a customer, for a name that none of them has yet. */
export function useAllClusters(customer: string, but?: string): FitCluster[] {
  const access = useAccess();
  const index = useLibraryIndex();
  return useMemo(
    () =>
      customer ? fitClusters(access, index.projects, index.activeId, customer, but, true) : [],
    [access, index, customer, but],
  );
}

/**
 * Where a guest of the open project can move to: the other clusters of the same customer, also
 * those nobody compares. Without the service all projects are one's own.
 */
export function useMoveTargets(): {
  targets: (OtherCluster & { may: boolean })[];
  link: FitLink | null;
} {
  const access = useAccess();
  const { projects, activeId } = useLibraryIndex();
  return useMemo(() => {
    const customer = access.projects[activeId]?.customer;
    const targets = projects.flatMap(({ id, name }) => {
      if (id === activeId || access.projects[id]?.customer !== customer) return [];
      const data = projectLibrary().read(id);
      if (!data || isEmptyProject(data) || data.config.meta.kept !== undefined) return [];
      const may = rightOf(id, access) === 'edit';
      return [{ id, name, config: data.config, guestIds: guestIdsOf(data), may }];
    });
    const fit = access.customers.find((c) => c.id === customer)?.fit;
    return { targets, link: fit?.link ?? null };
  }, [access, projects, activeId]);
}
