// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { useMemo } from 'react';
import { useLocale } from '../../i18n/index.ts';
import type { Locale } from '../../i18n/types.ts';
import { filePlaces, type PlaceChoice } from '../../lib/filePlace.ts';
import type { ProjectData } from '../../model/schema.ts';
import { useShown } from '../../store/asItRuns.ts';
import { projectLibrary, useLibraryIndex } from '../../store/projectLibrary.ts';
import { useProject } from '../../store/projectStore.ts';

type Placed = Pick<ProjectData, 'config' | 'history' | 'change'>;

/** Each project is worked out once, when somebody asks for it. */
function lookup(of: (project: string) => Placed | null, locale: Locale) {
  const known = new Map<string, PlaceChoice[]>();
  return (project: string): PlaceChoice[] => {
    const there = known.get(project);
    if (there) return there;
    const data = of(project);
    const list = data ? filePlaces(data, locale) : [];
    known.set(project, list);
    return list;
  };
}

/** What a file of a project can belong to; the open one as the page shows it. */
export function usePlaces(): (project: string) => PlaceChoice[] {
  const { activeId } = useLibraryIndex();
  const { config } = useShown();
  const history = useProject((s) => s.history);
  const change = useProject((s) => s.change);
  const locale = useLocale();
  return useMemo(
    () =>
      lookup(
        (id) => (id === activeId ? { config, history, change } : projectLibrary().read(id)),
        locale,
      ),
    [activeId, config, history, change, locale],
  );
}
