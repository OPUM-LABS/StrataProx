// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { useAccess } from '../../store/access.ts';
import { useLibraryIndex } from '../../store/projectLibrary.ts';
import { useMayEdit } from '../../store/useMayEdit.ts';
import { useFiles, type Files } from './useFiles.ts';
import { usePlaces } from './usePlaces.ts';
import type { PlaceChoice } from '../../lib/filePlace.ts';

export interface ProjectFiles extends Files {
  customer: string;
  project: string;
  places: PlaceChoice[];
  mayAdd: boolean;
}

/** The files of the open project, for pages that show those of one thing in it. */
export function useProjectFiles(): ProjectFiles {
  const { activeId } = useLibraryIndex();
  const customer = useAccess().projects[activeId]?.customer ?? '';
  const files = useFiles(customer);
  const places = usePlaces()(activeId);
  const mayEdit = useMayEdit();
  return {
    ...files,
    ...{ customer, project: activeId, places },
    mayAdd: mayEdit && files.list?.state === 'ok',
  };
}
