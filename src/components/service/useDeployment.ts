// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { useCallback, useEffect, useState } from 'react';
import { useT } from '../../i18n/index.ts';
import { deployment, ServiceFailure } from '../../lib/serviceApi.ts';
import type { Deployment } from '../../lib/serviceTypes.ts';

const POLL_MS = 1000;
const QUIET_MS = 10_000;

/** The deployment of the open project, for every stage of the plan. */
export interface DeploymentLink {
  /** undefined while it is not known, null without one. */
  state: Deployment | null | undefined;
  /** A script or read runs. */
  busy: boolean;
  error: string | null;
  dismiss: () => void;
  /** Does something with it and fetches it again; an error is shown, not thrown. */
  act: (work: () => Promise<unknown>) => Promise<void>;
}

/** `on`: the servers are set up from the app; otherwise nothing is asked. */
export function useDeployment(on: boolean): DeploymentLink {
  const { failures } = useT().service;
  const [state, setState] = useState<Deployment | null | undefined>(undefined);
  const [error, setError] = useState<string | null>(null);
  const refresh = useCallback(async () => {
    const next = await deployment();
    // Nothing new: the page has nothing to work out again.
    setState((was) => (JSON.stringify(was) === JSON.stringify(next) ? was : next));
  }, []);
  const fail = useCallback(
    (e: unknown) => setError(failures[e instanceof ServiceFailure ? e.code : 'offline']),
    [failures],
  );
  const act = useCallback(
    async (work: () => Promise<unknown>) => {
      try {
        await work();
        setError(null);
        await refresh();
      } catch (e) {
        fail(e);
      }
    },
    [fail, refresh],
  );
  useEffect(() => {
    if (on) deployment().then(setState, fail);
  }, [on, fail]);
  const busy = state?.runs.some((r) => !r.end) ?? false;
  useEffect(() => {
    if (!on) return;
    // Quiet here, a colleague can still start something in another browser.
    const look = () => {
      if (busy || !document.hidden) void refresh().catch(() => undefined);
    };
    const timer = window.setInterval(look, busy ? POLL_MS : QUIET_MS);
    return () => window.clearInterval(timer);
  }, [on, busy, refresh]);
  return { state: on ? state : null, busy, error, dismiss: () => setError(null), act };
}
