// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { useSyncExternalStore } from 'react';
import { goToElement } from './focusField.ts';
import { scrollToElement } from './scroll.ts';
import { goToSection, openSectionOf } from './sections.ts';

/**
 * The jumps of the page beside its sections, such as the chapters of a document: the left column
 * tells them, so that a small window can offer them at its bottom too (layout/OnThisPage.tsx).
 */

export interface Jump {
  id: string;
  title: string;
}
export interface JumpGroup {
  heading: string;
  lang?: string | undefined;
  items: readonly Jump[];
}

let groups: ReadonlyMap<string, JumpGroup> = new Map();
const listeners = new Set<() => void>();
const set = (next: ReadonlyMap<string, JumpGroup>) => {
  groups = next;
  for (const l of listeners) l();
};

/** Tells a group while it is on the page; returns how it goes. */
export function tellJumps(key: string, group: JumpGroup): () => void {
  set(new Map(groups).set(key, group));
  return () => {
    const next = new Map(groups);
    next.delete(key);
    set(next);
  };
}

export const useJumps = (): ReadonlyMap<string, JumpGroup> =>
  useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => void listeners.delete(l);
    },
    () => groups,
    () => groups,
  );

/** Scrolls to a part of the page, unfolded; `page`: where it is, when another one is open. */
export function jumpTo(id: string, page?: string): void {
  const target = document.getElementById(id);
  if (!target && page && window.location.hash !== page)
    return goToElement(page, [`#${CSS.escape(id)}, [data-section="${CSS.escape(id)}"]`]);
  if (!target) return goToSection(id);
  openSectionOf(target);
  if (target instanceof HTMLDetailsElement) target.open = true;
  scrollToElement(target);
}
