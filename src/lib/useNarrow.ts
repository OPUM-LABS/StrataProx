import { useSyncExternalStore } from 'react';

/** Where the columns of the page stand below each other (Tailwind `lg`). */
const NARROW = '(max-width: 1023.98px)';

const subscribe = (listener: () => void) => {
  const query = window.matchMedia(NARROW);
  query.addEventListener('change', listener);
  return () => query.removeEventListener('change', listener);
};

/** A phone, or a small window: no list of the page stands beside it. */
export const useNarrow = (): boolean =>
  useSyncExternalStore(
    subscribe,
    () => window.matchMedia(NARROW).matches,
    () => false,
  );
