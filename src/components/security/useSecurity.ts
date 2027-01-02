// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  acceptHole,
  checkSecurity,
  securityState,
  ServiceFailure,
  takeBackHole,
} from '../../lib/serviceApi.ts';
import { hasService } from '../../lib/service.ts';
import { useMayEdit } from '../../store/useMayEdit.ts';
import type { SecurityState } from '../../lib/serviceTypes.ts';
import { useProject } from '../../store/projectStore.ts';
import type { AcceptGiven } from './acceptContext.ts';

const POLL_MS = 2000;

export interface Security {
  /** Its connections that are there: the servers it follows, and the devices. */
  ids: string[];
  /** false = nothing is read by StrataProx itself. */
  any: boolean;
  /** One for each of them; null = not asked yet. */
  states: SecurityState[] | null;
  error: ServiceFailure['code'] | null;
  refresh: () => Promise<void>;
  /** Fetches the lists anew if they are old, and compares. */
  check: () => Promise<void>;
  accept: (given: AcceptGiven) => Promise<void>;
  takeBack: (key: string) => Promise<void>;
}

/** Known holes on the servers this project follows; compares by itself what is not yet compared. */
export function useSecurity(): Security {
  const canEdit = useMayEdit();
  const follows = useProject((s) => s.follows);
  const backup = useProject((s) => s.followsBackup);
  const devices = useProject((s) => s.devices);
  const key = [follows, backup, ...(devices ?? []).map((d) => d.connection)]
    .filter(Boolean)
    .join(' ');
  /** `ids` go with `states`; a machine somebody has removed since has none. */
  const [found, setFound] = useState<{
    key: string;
    ids: string[];
    states: SecurityState[];
  } | null>(null);
  const [error, setError] = useState<ServiceFailure['code'] | null>(null);
  /** Asked once for each read, so that a list that cannot be had is no endless loop. */
  const asked = useRef('');

  const refresh = useCallback(async () => {
    if (!hasService || !key) return;
    try {
      const all = await Promise.all(
        key.split(' ').map((id) =>
          securityState(id).then(
            (state) => [{ id, state }],
            (e: unknown) => {
              if (e instanceof ServiceFailure && e.code === 'notFound') return [];
              throw e;
            },
          ),
        ),
      );
      const known = all.flat();
      // With every one of them gone it is as before any was connected.
      setFound({ key, ids: known.map((k) => k.id), states: known.map((k) => k.state) });
      setError(null);
    } catch (e) {
      setError(e instanceof ServiceFailure ? e.code : 'offline');
    }
  }, [key]);
  const ids = useMemo(() => (found?.key === key ? found.ids : []), [found, key]);
  const check = useCallback(async () => {
    try {
      for (const id of ids) await checkSecurity(id);
    } catch (e) {
      setError(e instanceof ServiceFailure ? e.code : 'offline');
    }
    await refresh();
  }, [ids, refresh]);

  const change = useCallback(
    async (work: () => Promise<unknown>) => {
      try {
        await work();
      } catch (e) {
        setError(e instanceof ServiceFailure ? e.code : 'offline');
        return;
      }
      await refresh();
    },
    [refresh],
  );
  const accept = useCallback(
    (given: AcceptGiven) => change(() => Promise.all(ids.map((id) => acceptHole(id, given)))),
    [change, ids],
  );
  const takeBack = useCallback(
    (which: string) =>
      change(() =>
        Promise.all(
          ids.flatMap((id, i) => {
            const all = found?.states[i]?.accepted ?? [];
            const one = all.find((a) => a.key === which);
            // The same decision lies with each server of the project.
            const other = (found?.states ?? [])
              .flatMap((s) => s.accepted)
              .find((a) => a.key === which);
            const mine = one ?? all.find((a) => a.hole === other?.hole && a.package === other.package); // prettier-ignore
            return mine ? [takeBackHole(id, mine.key)] : [];
          }),
        ),
      ),
    [change, ids, found],
  );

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
  }, [stale, canEdit, key, check]);
  useEffect(() => {
    if (!busy) return;
    const timer = window.setInterval(() => void refresh(), POLL_MS);
    return () => window.clearInterval(timer);
  }, [busy, refresh]);
  return {
    ids,
    any: key !== '' && states?.length !== 0,
    states,
    error,
    refresh,
    check,
    accept,
    takeBack,
  };
}
