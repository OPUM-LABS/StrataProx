// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { useEffect, useMemo, useSyncExternalStore } from 'react';
import { fileEnds } from '../lib/fileApi.ts';
import { byEnd } from '../lib/fileEnds.ts';
import type { ListedFile } from '../lib/fileTypes.ts';
import { hasService } from '../lib/service.ts';
import { useLibraryIndex } from './projectLibrary.ts';

/**
 * Contracts and warranties that end, of everything whoever is signed in may see. Several pages
 * count them, so they are asked for once and again after a while. Self-hosted only.
 */
const NONE: ListedFile[] = [];
const AGAIN = 60_000;
let known = NONE;
let asked = 0;
const listeners = new Set<() => void>();
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};

/** `now`: somebody changed a file. */
export async function lookUpEnds(now = false): Promise<void> {
  if (!hasService || (!now && Date.now() - asked < AGAIN)) return;
  asked = Date.now();
  // Without them the page is what it was before.
  const next = await fileEnds().catch(() => null);
  if (!next || JSON.stringify(next.files) === JSON.stringify(known)) return;
  known = byEnd(next.files);
  listeners.forEach((l) => l());
}

export function useFileEnds(): ListedFile[] {
  const files = useSyncExternalStore(subscribe, () => known);
  useEffect(() => void lookUpEnds());
  return files;
}
/** Those of the open project. */
export function useProjectEnds(): ListedFile[] {
  const files = useFileEnds();
  const { activeId } = useLibraryIndex();
  return useMemo(() => files.filter((f) => f.project === activeId), [files, activeId]);
}
