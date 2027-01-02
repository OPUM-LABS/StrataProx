// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { create } from 'zustand';
import { ServiceFailure } from '../lib/serviceApi.ts';
import type { ReadErrorKind } from '../lib/serviceTypes.ts';

/**
 * The last live look at the servers of a project (engine/lookNow.ts): in the memory of this page
 * only, as it says how things are at one moment.
 */
export type LookProblem = ReadErrorKind | 'outdated' | ServiceFailure['code'] | 'empty';
export interface Looked {
  busy: boolean;
  /** What the servers answered; null = not asked yet, or it did not work. */
  text: string | null;
  problem: LookProblem | null;
  detail: string;
}
const NOTHING: Looked = { busy: false, text: null, problem: null, detail: '' };

export const useLooks = create<{
  of: Record<string, Looked>;
  set: (project: string, looked: Partial<Looked>) => void;
}>()((set) => ({
  of: {},
  set: (project, looked) =>
    set((s) => ({ of: { ...s.of, [project]: { ...(s.of[project] ?? NOTHING), ...looked } } })),
}));
export const useLook = (project: string): Looked => useLooks((s) => s.of[project]) ?? NOTHING;

type Answer =
  { text: string } | { failed: ReadErrorKind | 'outdated'; detail: string } | { output: string };

/** Asks, and keeps what came out; true = the servers answered. */
export async function lookNow(project: string, ask: () => Promise<Answer>): Promise<boolean> {
  const { set } = useLooks.getState();
  set(project, { busy: true, problem: null, detail: '' });
  try {
    const r = await ask();
    if ('text' in r && r.text.trim()) {
      set(project, { busy: false, text: r.text });
      return true;
    }
    if ('failed' in r) set(project, { busy: false, problem: r.failed, detail: r.detail });
    else set(project, { busy: false, problem: 'empty', detail: 'output' in r ? r.output : '' });
  } catch (e) {
    const problem = e instanceof ServiceFailure ? e.code : 'offline';
    set(project, { busy: false, problem });
  }
  return false;
}
