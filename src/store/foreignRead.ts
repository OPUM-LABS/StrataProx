// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { useSyncExternalStore } from 'react';

/** A read that is not of the cluster in its project: it waits until somebody has said what it is. */
export interface ForeignRead {
  project: string;
  /** What was read, and what the project has: name of the cluster ('' = none) and the servers. */
  read: { cluster: string; hosts: string[] };
  own: { cluster: string; hosts: string[] };
  take: () => void;
  leave: () => void;
}

let waiting: readonly ForeignRead[] = [];
const listeners = new Set<() => void>();
const set = (next: readonly ForeignRead[]) => {
  waiting = next;
  for (const l of listeners) l();
};

export const askForeign = (read: ForeignRead): void => set([...waiting, read]);
export const answeredForeign = (read: ForeignRead): void => set(waiting.filter((r) => r !== read));

export const waitingForeign = (): readonly ForeignRead[] => waiting;

const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => void listeners.delete(l);
};
/** The first one that waits in the open project. */
export const useForeignRead = (project: string): ForeignRead | undefined =>
  useSyncExternalStore(subscribe, waitingForeign).find((r) => r.project === project);
