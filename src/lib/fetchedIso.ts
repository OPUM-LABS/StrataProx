// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { useSyncExternalStore } from 'react';
import { STORAGE_PREFIX } from './appInfo.ts';

/**
 * Which built ISOs were downloaded in this browser, by the moment they were built: a new one is
 * a new download. The button for it then no longer looks like something left to do.
 */
const KEY = `${STORAGE_PREFIX}:iso-fetched`;
const KEPT = 20;

const listeners = new Set<() => void>();
/** Counts for this visit when the browser keeps nothing. */
let here: string[] = [];

function read(): string[] {
  try {
    const kept: unknown = JSON.parse(localStorage.getItem(KEY) ?? '[]');
    return Array.isArray(kept) ? kept.filter((x) => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

export const wasFetched = (builtAt: string): boolean =>
  here.includes(builtAt) || read().includes(builtAt);

export function noteFetched(builtAt: string): void {
  if (wasFetched(builtAt)) return;
  here = [...here, builtAt];
  try {
    localStorage.setItem(KEY, JSON.stringify([...read(), builtAt].slice(-KEPT)));
  } catch {
    // Storage blocked or full.
  }
  for (const l of listeners) l();
}

const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};

export const useFetched = (builtAt: string): boolean =>
  useSyncExternalStore(subscribe, () => wasFetched(builtAt));
