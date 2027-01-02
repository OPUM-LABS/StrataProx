// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { useCallback, useEffect, useState } from 'react';
import { useT } from '../../i18n/index.ts';
import { autoInstall, ServiceFailure } from '../../lib/serviceApi.ts';
import type { InstallState } from '../../lib/serviceTypes.ts';

const POLL_MS = 5000;

/** The installer's side of a deployment: its password and the machines that asked. */
export interface Install {
  state: InstallState | null;
  /** When it was fetched, to tell an assignment that ran out. */
  checked: number;
  error: string | null;
  dismiss: () => void;
  act: (work: () => Promise<unknown>) => Promise<void>;
}

/** `on`: there is a deployment; otherwise nothing is asked. */
export function useInstallState(on: boolean): Install {
  const failures = useT().service.failures;
  const [state, setState] = useState<InstallState | null>(null);
  const [checked, setChecked] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const fail = useCallback(
    (e: unknown) => setError(failures[e instanceof ServiceFailure ? e.code : 'offline']),
    [failures],
  );
  const refresh = useCallback(async () => {
    const s = await autoInstall();
    setState(s);
    setChecked(Date.now());
  }, []);
  useEffect(() => {
    if (!on) return;
    const look = () => void refresh().catch(fail);
    look();
    const timer = window.setInterval(look, POLL_MS);
    return () => window.clearInterval(timer);
  }, [on, refresh, fail]);
  const act = useCallback(
    async (work: () => Promise<unknown>) => {
      setError(null);
      try {
        await work();
        await refresh();
      } catch (e) {
        fail(e);
      }
    },
    [refresh, fail],
  );
  return {
    state: on ? state : null,
    checked: on ? checked : 0,
    error,
    dismiss: () => setError(null),
    act,
  };
}
