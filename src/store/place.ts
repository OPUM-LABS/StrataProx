// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import type { StateStorage } from 'zustand/middleware';
import { STORAGE_PREFIX } from '../lib/appInfo.ts';
import { WAS_OPEN_KEY } from './browserKeys.ts';

/**
 * Where the projects lie in the browser. Each has a place of its own, and each tab knows by itself
 * which one it shows: two tabs can have two projects open, and never one text for the wrong one.
 * Before that, all tabs shared one place for “the open project” (`OLD_KEY`).
 */
export const LIBRARY_KEY = `${STORAGE_PREFIX}:projects`;
export const projectKey = (id: string) => `${LIBRARY_KEY}:${id}`;
export const OLD_KEY = `${STORAGE_PREFIX}:project`;
/** In the storage of the tab: the project it shows, for when it is loaded again. */
export const TAB_KEY = `${STORAGE_PREFIX}:tab`;
/** The open project as it was when it was opened, for the day its own copy cannot be read. */
export const OPENED_KEY = `${STORAGE_PREFIX}:opened`;

/** Which place the store writes to; null = not told yet, then the old one. */
export interface Place {
  key: string | null;
  /** Somebody signed out: this page writes nothing any more. */
  closed?: true;
}

/** What the store keeps, as a project file. The same content gives the same text. */
export function asFile(value: string): string {
  const { state, version } = JSON.parse(value) as {
    state: { config?: { meta?: { updatedAt?: string } } };
    version: number;
  };
  return JSON.stringify({ app: 'strataprox', schemaVersion: version, exportedAt: state.config?.meta?.updatedAt ?? '', project: state }); // prettier-ignore
}

/** A project file, as the store wants it; what is none comes back as it is, to be reported. */
export function asState(raw: string): string {
  try {
    const file = JSON.parse(raw) as { app?: string; schemaVersion?: number; project?: unknown };
    if (file?.app !== 'strataprox' || typeof file.schemaVersion !== 'number') return raw;
    return JSON.stringify({ state: file.project, version: file.schemaVersion });
  } catch {
    return raw;
  }
}

const changedAt = (raw: unknown): string => {
  try {
    const v = JSON.parse(String(raw)) as Record<string, { config?: { meta?: { updatedAt?: string } } }>; // prettier-ignore
    return (v.state ?? v.project)?.config?.meta?.updatedAt ?? '';
  } catch {
    return '';
  }
};

/**
 * What stands in the old place goes to the place of its project, once. A page of before the update
 * may still write there: then only what is not older counts. False = there was no room, and nothing
 * was moved.
 */
export function moveOut(storage: StateStorage, id: string): boolean {
  const old = storage.getItem(OLD_KEY);
  if (typeof old !== 'string') return true;
  const own = storage.getItem(projectKey(id));
  if (typeof own === 'string' && changedAt(own) > changedAt(old) && changedAt(old) !== '') {
    storage.removeItem(OLD_KEY);
    return true;
  }
  let file: string;
  try {
    file = asFile(old);
  } catch {
    // Cut off: the store says so, and keeps a copy of it.
    file = old;
  }
  try {
    storage.setItem(projectKey(id), file);
  } catch {
    // Full: it is the same project twice, so its older copy makes the room.
    try {
      storage.removeItem(projectKey(id));
      storage.setItem(projectKey(id), file);
    } catch {
      if (typeof own === 'string') storage.setItem(projectKey(id), own);
      return false;
    }
  }
  storage.removeItem(OLD_KEY);
  return true;
}

/** The project a tab starts with: the one it had, else the one opened last; null = none yet. */
export function startPlace(storage: StateStorage, tab?: StateStorage): string | null {
  try {
    const raw = storage.getItem(LIBRARY_KEY);
    const index = typeof raw === 'string' ? (JSON.parse(raw) as { activeId?: unknown; projects?: { id: string }[] }) : null; // prettier-ignore
    if (!index || typeof index.activeId !== 'string' || !Array.isArray(index.projects)) return null;
    if (!moveOut(storage, index.activeId)) return null;
    // After signing in again, where another tab has fetched the projects already.
    const mine = tab?.getItem(TAB_KEY) ?? tab?.getItem(WAS_OPEN_KEY);
    return index.projects.some((p) => p.id === mine) ? String(mine) : index.activeId;
  } catch {
    return null;
  }
}
