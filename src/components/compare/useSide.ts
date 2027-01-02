// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { useEffect, useMemo, useState } from 'react';
import { refText, type CompareRef } from '../../lib/compareRef.ts';
import { hasService } from '../../lib/service.ts';
import type { ProjectInfo } from '../../lib/serviceTypes.ts';
import { parseProjectFile } from '../../model/projectFile.ts';
import type { ProjectData } from '../../model/schema.ts';
import { projectLibrary, useLibraryIndex } from '../../store/projectLibrary.ts';
import { pickProjectData, useProject } from '../../store/projectStore.ts';
import { projectRevision, projectRevisions, useProjectSync } from '../../store/serviceProjects.ts';

/** `undefined` = still loading, null = cannot be read. */
export type SideData = ProjectData | null | undefined;

/** The project or the older version that `ref` names. */
export function useSide(ref: CompareRef): SideData {
  const index = useLibraryIndex();
  // The open project changes live.
  const live = useProject((s) => s);
  const isLive = ref.id === index.activeId;
  const now = useMemo(
    () => (isLive ? pickProjectData(live) : projectLibrary().read(ref.id)),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [isLive && live, index, ref.id],
  );
  const key = refText(ref);
  const [old, setOld] = useState<{ key: string; data: ProjectData | null } | null>(null);
  const { id, revision } = ref;
  useEffect(() => {
    if (revision === undefined) return;
    let gone = false;
    projectRevision(id, revision).then(
      ({ text }) => {
        const r = parseProjectFile(text);
        if (!gone) setOld({ key, data: r.ok ? r.project : null });
      },
      () => !gone && setOld({ key, data: null }),
    );
    return () => {
      gone = true;
    };
  }, [id, key, revision]);
  if (revision === undefined) return now;
  return old?.key === key ? old.data : undefined;
}

/** The older versions of a project, newest first; none where nobody keeps them. */
export function useVersions(id: string): ProjectInfo[] {
  const { local } = useProjectSync();
  const kept = hasService && !local.includes(id);
  const [found, setFound] = useState<{ id: string; list: ProjectInfo[] } | null>(null);
  useEffect(() => {
    if (!kept) return;
    let gone = false;
    projectRevisions(id).then(
      (list) => !gone && setFound({ id, list }),
      () => undefined,
    );
    return () => {
      gone = true;
    };
  }, [id, kept]);
  return kept && found?.id === id ? found.list : [];
}
