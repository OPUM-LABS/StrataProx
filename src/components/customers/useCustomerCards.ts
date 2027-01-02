// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { useMemo } from 'react';
import { useLocale } from '../../i18n/index.ts';
import { endsDue } from '../../lib/fileEnds.ts';
import { localDay } from '../../lib/routines.ts';
import { projectCard, type ProjectCard } from '../../lib/projectCard.ts';
import type { ProjectData } from '../../model/schema.ts';
import { useAccess } from '../../store/access.ts';
import { useFileEnds } from '../../store/fileEnds.ts';
import { isEmptyProject } from '../../store/newProject.ts';
import { projectLibrary, useLibraryIndex, type ProjectEntry } from '../../store/projectLibrary.ts';
import { pickProjectData, useProject } from '../../store/projectStore.ts';
import { useNow } from '../operation/useOperation.ts';
import { useDeployments } from '../projects/useDeployments.ts';

export interface CustomerProject {
  entry: ProjectEntry;
  data: ProjectData;
  card: ProjectCard;
  /** The state before a change: no cluster of its own that could be well or not. */
  kept: boolean;
}

/** The projects of every customer with how they stand; `only`: of this one. */
export function useCustomerCards(only?: string) {
  const access = useAccess();
  const index = useLibraryIndex();
  const live = useProject((s) => s);
  const locale = useLocale();
  const now = useNow();
  const [deployments, lookAgain] = useDeployments();
  const files = useFileEnds();
  /** Contracts and warranties somebody has to think of now. */
  const ends = useMemo(() => endsDue(files, localDay(new Date(now))), [files, now]);
  const projects = useMemo(() => {
    const out = new Map<string, CustomerProject[]>();
    for (const e of index.projects) {
      const customer = access.projects[e.id]?.customer;
      if (!customer || (only && customer !== only)) continue;
      const active = e.id === index.activeId;
      const data = active ? pickProjectData(live) : projectLibrary().read(e.id);
      // The empty one a new StrataProx begins with is nobody's project yet.
      if (!data || isEmptyProject(data)) continue;
      const deploying = deployments.some((d) => d.projectId === e.id);
      const own = out.get(customer) ?? [];
      own.push({
        // The name of the open one is live in the store.
        entry: active ? { ...e, name: data.config.meta.name } : e,
        data,
        card: projectCard(
          ...([data, new Date(now), locale, deploying] as const),
          ends.filter((f) => f.project === e.id).length,
        ),
        kept: data.config.meta.kept !== undefined,
      });
      out.set(customer, own);
    }
    for (const list of out.values())
      list.sort((a, b) => a.entry.name.localeCompare(b.entry.name, undefined, { numeric: true }));
    return out;
  }, [index, live, access, only, deployments, ends, now, locale]);
  return { projects, ends, deployments, lookAgain };
}
