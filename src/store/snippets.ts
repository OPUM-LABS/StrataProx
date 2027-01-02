// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { useSyncExternalStore } from 'react';
import { hasService } from '../lib/service.ts';
import { postJson, readJson, ServiceFailure } from '../lib/serviceApi.ts';
import type { SnippetDraft, SnippetList } from '../lib/snippetTypes.ts';

/**
 * The snippets whoever is signed in may see, for their page and for the search. They are looked up
 * when one of the two is opened. Self-hosted only.
 */
let known: SnippetList | null = null;
const listeners = new Set<() => void>();
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};
/** null = not known yet. */
export const useSnippets = (): SnippetList | null => useSyncExternalStore(subscribe, () => known);

export async function lookUpSnippets(): Promise<void> {
  if (!hasService) return;
  const next = await readJson<SnippetList>('snippets');
  if (JSON.stringify(next) === JSON.stringify(known)) return;
  known = next;
  listeners.forEach((l) => l());
}
/** Its ID. */
export async function saveSnippet(draft: SnippetDraft): Promise<string> {
  try {
    const { id } = await postJson<{ id: string }>('snippets/save', draft);
    await lookUpSnippets();
    return id;
  } catch (e) {
    // What the colleague did has to be there as soon as this one is closed.
    if (e instanceof ServiceFailure && ['snippetNewer', 'snippetGone'].includes(e.code))
      await lookUpSnippets().catch(() => undefined);
    throw e;
  }
}
export async function removeSnippet(id: string): Promise<void> {
  await postJson('snippets/remove', { id });
  await lookUpSnippets();
}
