// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { useSyncExternalStore } from 'react';
import { rightOf } from './access.ts';
import { projectLibrary } from './projectLibrary.ts';
import { projectStore } from './projectStore.ts';
import { hasService, isAdmin } from '../lib/service.ts';

/**
 * Somebody who may only look: a click that would change the project does nothing, and the page says
 * so right away, instead of showing a change that is gone a moment later. What the page changes by
 * itself is held back without a word.
 */
const SHOWN_MS = 6000;
const BY_HAND_MS = 1500;
let touched = 0;
let refusedAt = 0;
let timer = 0;
const listeners = new Set<() => void>();
const tell = () => listeners.forEach((l) => l());

export function startLookOnly() {
  if (!hasService || isAdmin) return;
  for (const kind of ['pointerup', 'keydown', 'change'])
    window.addEventListener(kind, () => (touched = Date.now()), true);
  projectStore.guard.blocked = () => rightOf(projectLibrary().getIndex().activeId) === 'view';
  projectStore.guard.refused = () => {
    if (Date.now() - touched > BY_HAND_MS) return;
    refusedAt = Date.now();
    window.clearTimeout(timer);
    timer = window.setTimeout(() => {
      refusedAt = 0;
      tell();
    }, SHOWN_MS);
    tell();
  };
}

/** Whether a change was just refused. */
export const useRefused = (): boolean =>
  useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => refusedAt > 0,
  );
