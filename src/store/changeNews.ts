// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { workOf } from '../lib/withoutReads.ts';
import { create } from 'zustand';
import type { ProjectData } from '../model/schema.ts';

/** The change that goes on after another one, and the steps of it that are open again. */
export interface GoesOn {
  name: string;
  /** By their keys: once ticked again there is nothing to say of them. */
  again: { key: string; title: string }[];
}
interface Cancelled {
  of: string;
  project: ProjectData;
  /** What the project looked like right after it (`lookOf`). */
  after: string;
  next: GoesOn | null;
}
interface ChangeNews {
  /** The change that was just finished; `of`: the project it belongs to. */
  finished: { of: string; name: string; next: GoesOn | null } | null;
  /** The project as it was with the change that was just cancelled. */
  cancelled: Cancelled | null;
  set: (news: Partial<Pick<ChangeNews, 'finished' | 'cancelled'>>) => void;
}

/**
 * All of a project but when it was saved, and what a read has written into it: an edit that was taken
 * back leaves it as it was. Whatever order its parts stand in, which is another one after the page was
 * loaded: else a mere reload counted as an edit (round 27).
 */
export const lookOf = (p: ProjectData): string =>
  // That the papers were fetched is no edit (round 32).
  workOf({ ...p, ready: undefined, handover: p.handover && { ...p.handover, kept: undefined }, config: { ...p.config, report: null as never, meta: { ...p.config.meta, updatedAt: '' } } }); // prettier-ignore

const KEY = 'strataprox:cancelled-change';
/** For this window only: after a reload it is still there, and gone with the window. */
function kept(): Cancelled | null {
  try {
    const text = sessionStorage.getItem(KEY);
    return text ? (JSON.parse(text) as Cancelled) : null;
  } catch {
    return null;
  }
}
function keep(cancelled: Cancelled | null): void {
  try {
    if (cancelled) sessionStorage.setItem(KEY, JSON.stringify(cancelled));
    else sessionStorage.removeItem(KEY);
  } catch {
    // No room for it: then it is there until the page is loaded again.
  }
}

/** What just happened to a change: still there after a look at another page. */
export const useChangeNews = create<ChangeNews>()((set) => ({
  finished: null,
  cancelled: kept(),
  set: (news) => {
    if (news.cancelled !== undefined) keep(news.cancelled);
    set(news);
  },
}));
