import { create } from 'zustand';

/**
 * What somebody entered for the names only the servers know, such as the new disk: the commands of
 * a repair are then complete. Kept as long as the page is open, and nowhere else.
 */
export const useBlanks = create<{
  given: Record<string, string>;
  set: (key: string, value: string) => void;
}>((set) => ({
  given: {},
  set: (key, value) => set((s) => ({ given: { ...s.given, [key]: value } })),
}));
