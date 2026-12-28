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

/** What the servers without Proxmox VE told so far; looked at again while somebody reads. */
export function useReadingState(): ReadingLink {
  const failures = useT().service.failures;
  const [state, setState] = useState<ReadingState | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [working, setWorking] = useState(false);
  const fail = useCallback(
    (e: unknown) => setError(failures[e instanceof ServiceFailure ? e.code : 'offline']),
    [failures],
  );
  const refresh = useCallback(async () => setState(await readingState()), []);
  const begun = !!state?.since;
  useEffect(() => {
    // One look that fails is made up for by the next.
    const look = () => void refresh().catch(() => undefined);
    look();
    if (!begun) return;
    const timer = window.setInterval(look, POLL_MS);
    return () => window.clearInterval(timer);
  }, [refresh, begun]);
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
