import { useSyncExternalStore } from 'react';

/** What another tab of this browser did with the project of this one, until somebody has read it. */
export type FromTab =
  /** It was deleted there; `id` to see when it is back. */
  | { what: 'deleted'; id: string; name: string }
  /** It was edited there, or an older version was taken back: this page changed with it. */
  | { what: 'changed'; id: string; name: string };

/** Two tabs at work at once: said again only after a while, or nobody reads it any more. */
const QUIET_MS = 5 * 60_000;
let now: FromTab | null = null;
let read = 0;
const listeners = new Set<() => void>();
export function sayFromTab(next: FromTab | null) {
  if (next?.what === 'changed' && (now !== null || Date.now() - read < QUIET_MS)) return;
  if (next === null) read = Date.now();
  now = next;
  listeners.forEach((l) => l());
}
const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => void listeners.delete(l);
};
export const useFromTab = (): FromTab | null => useSyncExternalStore(subscribe, () => now);
