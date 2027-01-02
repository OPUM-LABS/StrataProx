// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { hasService, isAdmin } from '../lib/service.ts';
import { rightOf, useAccess } from './access.ts';
import { useLibraryIndex } from './projectLibrary.ts';

/** Whether whoever is signed in may change the open project; the service checks it anyway. */
export function useMayEdit(): boolean {
  const access = useAccess();
  const { activeId } = useLibraryIndex();
  return !hasService || isAdmin || rightOf(activeId, access) === 'edit';
}
