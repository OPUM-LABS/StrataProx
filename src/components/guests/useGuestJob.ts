// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { useCallback, useEffect, useRef, useState } from 'react';
import { canDeploy } from '../../lib/service.ts';
import { forgetGuestJob, guestJob, guestRead } from '../../lib/serviceApi.ts';
import type { GuestJob } from '../../lib/serviceTypes.ts';
import { useServerReads } from '../output/useServerReads.ts';

export interface GuestCreating {
  job: GuestJob | null;
  /** The guest that was just created, until the page is left or it is put away. */
  created: GuestJob | null;
  /** Asks again right after something was started. */
  refresh: () => Promise<void>;
  /** Puts a finished job or the message about a created guest away. */
  clear: () => void;
}

const POLL_MS = 1000;

/** The guest StrataProx is creating for this project; the read afterwards goes into the project. */
export function useGuestJob(): GuestCreating {
  const [job, setJob] = useState<GuestJob | null>(null);
  const [created, setCreated] = useState<GuestJob | null>(null);
  const { load } = useServerReads();
  const taking = useRef(false);
  const refresh = useCallback(async () => {
    if (!canDeploy) return;
    try {
      setJob(await guestJob());
    } catch {
      // Not reachable for a moment: what is known stays.
    }
  }, []);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- set once the service answers
    void refresh();
  }, [refresh]);
  const running = job !== null && job.result === null;
  useEffect(() => {
    if (!running) return;
    const timer = window.setInterval(() => void refresh(), POLL_MS);
    return () => window.clearInterval(timer);
  }, [running, refresh]);
  useEffect(() => {
    if (!job || job.phase !== 'read' || job.result !== 'ok' || taking.current) return;
    taking.current = true;
    void (async () => {
      try {
        if (job.read) load([{ source: job.host, text: await guestRead() }]);
        // Taken once: a later visit must not put this read over a newer one.
        await forgetGuestJob();
        setCreated(job);
        setJob(null);
      } catch {
        // The next visit takes it.
      } finally {
        taking.current = false;
      }
    })();
  }, [job, load]);
  return {
    job,
    created,
    refresh,
    clear: () => {
      setCreated(null);
      if (running) return;
      setJob(null);
      void forgetGuestJob().catch(() => undefined);
    },
  };
}
