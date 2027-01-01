import { useSyncExternalStore } from 'react';

/** The project of this tab was deleted in another one: said until somebody has read it. */
let name: string | null = null;
const listeners = new Set<() => void>();
export function sayTaken(next: string | null) {
  name = next;
  listeners.forEach((l) => l());
}
const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => void listeners.delete(l);
};
export const useTaken = (): string | null => useSyncExternalStore(subscribe, () => name);
