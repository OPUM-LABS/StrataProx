// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { useSyncExternalStore } from 'react';
import type { Into } from '../lib/pendingReads.ts';

/** The window with every other way to read the servers; null = closed. */
let into: Into | null = null;
const listeners = new Set<() => void>();
const set = (next: Into | null) => {
  into = next;
  for (const l of listeners) l();
};

export const openReadWindow = (where: Into): void => set(where);
export const closeReadWindow = (): void => set(null);

const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => void listeners.delete(l);
};
export const useReadWindow = (): Into | null => useSyncExternalStore(subscribe, () => into);
