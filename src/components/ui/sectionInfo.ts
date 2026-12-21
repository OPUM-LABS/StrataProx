import { createContext } from 'react';

/** What a page knows about one of its sections, shown while it is folded. */
export interface SectionInfo {
  /** The answers in it, in one line. */
  text: string;
  /** Nothing in it was changed. */
  isDefault: boolean;
  /** Not one of the main questions: it starts folded. */
  folded: boolean;
}

/** By section id; a section the page says nothing about is as it is. */
export const SectionInfoContext = createContext<Readonly<Record<string, SectionInfo>>>({});
