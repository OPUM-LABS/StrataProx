import { create } from 'zustand';

/** What was just finished on a page that led here: said once, where one arrives. */
export const useNotice = create<{ text: string; say: (text: string) => void }>((set) => ({
  text: '',
  say: (text) => set({ text }),
}));
