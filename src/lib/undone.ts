/** Fields with an entry that was never saved show the design again once something is undone. */
const listeners = new Set<() => void>();
export const onUndone = (fn: () => void): (() => void) => {
  listeners.add(fn);
  return () => void listeners.delete(fn);
};
export const tellUndone = (): void => listeners.forEach((fn) => fn());
