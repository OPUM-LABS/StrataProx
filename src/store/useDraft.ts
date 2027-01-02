// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { useCallback, useState } from 'react';
import { SIGNED_OUT } from '../lib/service.ts';
import { useLibraryIndex } from './projectLibrary.ts';

/**
 * Text that somebody has typed and not saved yet: it is there again when they come back from another
 * project, and only in the project it was typed in (round 28). In memory only, never for a password.
 */
const drafts = new Map<string, string>();
if (typeof window !== 'undefined') window.addEventListener(SIGNED_OUT, () => drafts.clear());

/** The text, how to change it, and how to forget it once it is saved. */
export function useDraft(field: string, start = ''): [string, (text: string) => void, () => void] {
  const { activeId } = useLibraryIndex();
  const key = `${activeId} ${field}`;
  const [, again] = useState(0);
  const set = useCallback(
    (text: string) => {
      if (text === start) drafts.delete(key);
      else drafts.set(key, text);
      again((n) => n + 1);
    },
    [key, start],
  );
  return [drafts.get(key) ?? start, set, () => set(start)];
}

/** Whether something was left typed there: then its form opens by itself. */
export function useHasDraft(field: string): boolean {
  const { activeId } = useLibraryIndex();
  return drafts.has(`${activeId} ${field}`);
}
