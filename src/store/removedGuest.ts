// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { useSyncExternalStore } from 'react';
import type { Guest } from '../model/guests.ts';
import type { ProjectConfig } from '../model/schema.ts';
import { projectStore } from './projectStore.ts';

/** The guest that was removed last, until the page is left: a slip of the finger has a way back. */
interface Removed {
  guest: Guest;
  /** Which backup jobs named it. */
  jobs: ProjectConfig['backup']['jobs'];
  /** Of this project only. */
  of: string;
}
let removed: Removed | null = null;
const listeners = new Set<() => void>();
const set = (next: Removed | null) => {
  removed = next;
  listeners.forEach((l) => l());
};

export function removeWithWayBack(guest: Guest) {
  const { config, removeGuest } = projectStore.getState();
  set({ guest, jobs: config.backup.jobs, of: config.meta.createdAt });
  removeGuest(guest.id);
}
export function bringBack() {
  if (!removed) return;
  const { guest, jobs } = removed;
  const { saveGuest, changeBackup, config } = projectStore.getState();
  saveGuest(guest);
  if (jobs && jobs !== config.backup.jobs)
    changeBackup((c) => ({ ...c, backup: { ...c.backup, jobs } }));
  set(null);
}
export const forgetRemoved = () => set(null);

export function useRemovedGuest(project: string): Guest | null {
  const now = useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => void listeners.delete(l);
    },
    () => removed,
  );
  return now && now.of === project ? now.guest : null;
}
