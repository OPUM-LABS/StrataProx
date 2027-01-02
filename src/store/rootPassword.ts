// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { create } from 'zustand';

/**
 * The root password of the servers while somebody goes through a round: in the memory of this
 * page only, for one project, and not for long. It is never saved.
 */

export const KEEP_MS = 30 * 60_000;

interface Kept {
  project: string;
  /** For every server of the cluster, or only for the named one. */
  host: string | null;
  password: string;
}
let timer: ReturnType<typeof setTimeout> | undefined;

export const useRootPassword = create<{
  kept: readonly Kept[];
  keep: (one: Kept) => void;
  forget: () => void;
}>()((set) => ({
  kept: [],
  keep: (one) => {
    clearTimeout(timer);
    timer = setTimeout(() => set({ kept: [] }), KEEP_MS);
    set((s) => ({
      kept: [
        one,
        ...s.kept.filter(
          (k) => k.project === one.project && one.host !== null && k.host !== one.host,
        ),
      ],
    }));
  },
  forget: () => {
    clearTimeout(timer);
    set({ kept: [] });
  },
}));

/** The one for this server; what was given for it alone goes before the one for all. */
export const passwordFor = (kept: readonly Kept[], project: string, host: string): string | null =>
  (
    kept.find((k) => k.project === project && k.host === host) ??
    kept.find((k) => k.project === project && k.host === null)
  )?.password ?? null;
