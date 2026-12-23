import { useSyncExternalStore } from 'react';

/**
 * The files loaded on the import page and the project made from them (PLAN.md v1.29). Kept
 * while the app is open, so the list of open points is still there on the way back from the
 * wizard. Never stored: the raw data holds more than the project needs.
 */
export interface ImportSession {
  /** `connection`: read by a server that stays connected; the project then follows it. */
  files: { source: string; text: string; connection?: string }[];
  /** Somebody looked through what was recognised. */
  checked?: boolean;
  /** Library ID of the project made from the files; null = not made yet. */
  projectId: string | null;
}

const EMPTY: ImportSession = { files: [], projectId: null };
let session = EMPTY;
const listeners = new Set<() => void>();

export function setImportSession(next: ImportSession | null) {
  session = next ?? EMPTY;
  listeners.forEach((l) => l());
}

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};
export const importSession = (): ImportSession => session;
export const useImportSession = (): ImportSession => useSyncExternalStore(subscribe, () => session);
