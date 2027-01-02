// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { useSyncExternalStore } from 'react';
import type { ProjectConfig } from '../../model/schema.ts';

/** The solution applied last, so it can be undone. Kept only while the page is open. */
interface Fixed {
  title: string;
  before: ProjectConfig;
  after: ProjectConfig;
}
let last: Fixed | null = null;
const listeners = new Set<() => void>();

export function setFixed(next: Fixed | null): void {
  last = next;
  listeners.forEach((l) => l());
}
const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};
export const useFixed = (): Fixed | null => useSyncExternalStore(subscribe, () => last);
