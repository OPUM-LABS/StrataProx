import { useCallback, useEffect, useRef, useState } from 'react';
import { checkSecurity, securityState, ServiceFailure } from '../../lib/serviceApi.ts';
import { canEdit, hasService } from '../../lib/service.ts';
import type { SecurityState } from '../../lib/serviceTypes.ts';
import { useProject } from '../../store/projectStore.ts';

const POLL_MS = 2000;

export interface Security {
  /** The servers the project follows; none = nothing is read by StrataProx itself. */
  ids: string[];
  /** One for each of them; null = not asked yet. */
  states: SecurityState[] | null;
  error: ServiceFailure['code'] | null;
  refresh: () => Promise<void>;
  /** Fetches the lists anew if they are old, and compares. */
  check: () => Promise<void>;
}

/** Known holes on the servers this project follows; compares by itself what is not yet compared. */
export function useSecurity(): Security {
  const follows = useProject((s) => s.follows);
  const backup = useProject((s) => s.followsBackup);
  const key = [follows, backup].filter(Boolean).join(' ');
  const [found, setFound] = useState<{ key: string; states: SecurityState[] } | null>(null);
  const [error, setError] = useState<ServiceFailure['code'] | null>(null);
  /** Asked once for each read, so that a list that cannot be had is no endless loop. */
  const asked = useRef('');

  const refresh = useCallback(async () => {
    if (!hasService || !key) return;
    try {
      const states = await Promise.all(key.split(' ').map((id) => securityState(id)));
      setFound({ key, states });
      setError(null);
    } catch (e) {
      setError(e instanceof ServiceFailure ? e.code : 'offline');
    }
  }, [key]);
  const check = useCallback(async () => {
    try {
      for (const id of key.split(' ')) await checkSecurity(id);
    } catch (e) {
      setError(e instanceof ServiceFailure ? e.code : 'offline');
    }
    await refresh();
  }, [key, refresh]);

  useEffect(() => {
    void Promise.resolve().then(refresh);
  }, [refresh]);
  const states = found?.key === key ? found.states : null;
  const busy = states?.some((s) => s.working) ?? false;
  const stale = states?.some((s) => s.on && !s.fresh && !s.working) ?? false;
  useEffect(() => {
    if (!stale || !canEdit || asked.current === key) return;
    asked.current = key;
    void check();
  }, [stale, key, check]);
  useEffect(() => {
    if (!busy) return;
    const timer = window.setInterval(() => void refresh(), POLL_MS);
    return () => window.clearInterval(timer);
  }, [busy, refresh]);
  return { ids: key ? key.split(' ') : [], states, error, refresh, check };
}
