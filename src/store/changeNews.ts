import { create } from 'zustand';
import type { ProjectData } from '../model/schema.ts';

/** The change that goes on after another one, and the steps of it that are open again. */
export interface GoesOn {
  name: string;
  /** By their keys: once ticked again there is nothing to say of them. */
  again: { key: string; title: string }[];
}
interface ChangeNews {
  /** The change that was just finished; `of`: the project it belongs to. */
  finished: { of: string; name: string; next: GoesOn | null } | null;
  /** The project as it was with the change that was just cancelled. */
  cancelled: { of: string; project: ProjectData; at: string; next: GoesOn | null } | null;
  set: (news: Partial<Pick<ChangeNews, 'finished' | 'cancelled'>>) => void;
}

/** What just happened to a change: still there after a look at another page. */
export const useChangeNews = create<ChangeNews>()((set) => ({
  finished: null,
  cancelled: null,
  set: (news) => set(news),
}));
