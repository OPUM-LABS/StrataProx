// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { useCallback, useEffect, useState } from 'react';
import { useT } from '../../i18n/index.ts';
import { readingState, ServiceFailure } from '../../lib/serviceApi.ts';
import type { ReadingState } from '../../lib/serviceTypes.ts';

const POLL_MS = 4000;

export interface ReadingLink {
  /** null = not asked yet. */
  state: ReadingState | null;
  error: string | null;
  working: boolean;
  dismiss: () => void;
  act: (work: () => Promise<unknown>) => Promise<void>;
}

/**
 * What the servers of this project without Proxmox VE told so far; looked at again while somebody
 * reads. null = nobody can read them here.
 */
export function useReadingState(project: string | null): ReadingLink {
  const failures = useT().service.failures;
  // Another project has other servers.
  const [found, setFound] = useState<{ of: string; state: ReadingState } | null>(null);
  const state = found && found.of === project ? found.state : null;
  const [error, setError] = useState<string | null>(null);
  const [working, setWorking] = useState(false);
  const fail = useCallback(
    (e: unknown) => setError(failures[e instanceof ServiceFailure ? e.code : 'offline']),
    [failures],
  );
  const refresh = useCallback(async () => {
    if (project === null) return;
    const now = await readingState();
    setFound({ of: project, state: now });
  }, [project]);
  const begun = !!state?.since;
  useEffect(() => {
    if (project === null) return;
    // One look that fails is made up for by the next.
    const look = () => void refresh().catch(() => undefined);
    look();
    if (!begun) return;
    const timer = window.setInterval(look, POLL_MS);
    return () => window.clearInterval(timer);
  }, [project, refresh, begun]);
  const act = useCallback(
    async (work: () => Promise<unknown>) => {
      setError(null);
      setWorking(true);
      try {
        await work();
        await refresh();
      } catch (e) {
        fail(e);
      }
      setWorking(false);
    },
    [refresh, fail],
  );
  return { state, error, working, dismiss: () => setError(null), act };
}
