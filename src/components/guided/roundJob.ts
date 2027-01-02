// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { stillRunning } from '../../engine/updateRound.ts';
import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { canDeploy } from '../../lib/service.ts';
import { forgetRoundJob, roundJob, roundRead } from '../../lib/serviceApi.ts';
import type { RoundJob, RoundKind } from '../../lib/serviceTypes.ts';
import { useServerReads } from '../output/useServerReads.ts';

export interface RoundJobs {
  job: RoundJob | null;
  /** Asks again right after something was started. */
  refresh: () => Promise<void>;
  /** Puts a finished step away. */
  clear: () => void;
}

const POLL_MS = 1500;

/** Its server is through with it: it is back, or its updates needed no restart. */
const isBack = (job: RoundJob) =>
  ['restart', 'server', 'lists'].includes(job.step) ||
  (job.step === 'update' && job.restart === false);

/**
 * The step StrataProx runs for this project. `kinds`: those this page is about. What runs is shown on
 * every page, but only its own page takes a finished one: it would be lost for that otherwise. After a restart the servers were read: that goes into
 * the project, and `onBack` is told since when the server is a new one. `goesOn` names other steps
 * that need nobody once they went through: `onBack` is told of them as well.
 */
export function useRoundJob(
  kinds: readonly RoundKind[],
  onBack: (job: RoundJob) => void,
  goesOn: (job: RoundJob) => boolean = () => false,
  /** A whole server stopped on the way: told once, and the step stays to be looked at. */
  onStop: (job: RoundJob) => void = () => undefined,
): RoundJobs {
  const [job, setJob] = useState<RoundJob | null>(null);
  const { load } = useServerReads();
  const taken = useRef('');
  const told = useRef(onBack);
  const passes = useRef(goesOn);
  const stops = useRef(onStop);
  const mine = kinds.join(',');
  useEffect(() => {
    told.current = onBack;
    passes.current = goesOn;
    stops.current = onStop;
  });
  const refresh = useCallback(async () => {
    if (!canDeploy) return;
    try {
      setJob(await roundJob(mine.split(',') as RoundKind[]));
    } catch {
      // Not reachable for a moment: what is known stays.
    }
  }, [mine]);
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
    if (!job || job.result === null || taken.current === job.startedAt) return;
    // It ran while this page was open, and is of another one.
    if (!mine.split(',').includes(job.kind)) return;
    const its = [job.kind];
    if (job.result !== 'ok') {
      if (job.step !== 'server') return;
      taken.current = job.startedAt;
      stops.current(job);
      // What it found belongs into the project all the same.
      if (job.read)
        void roundRead(its).then(
          (text) => load([{ source: job.host, text }]),
          () => undefined,
        );
      return;
    }
    if (!isBack(job) && !passes.current(job)) return;
    taken.current = job.startedAt;
    void (async () => {
      try {
        const text = job.read ? await roundRead(its) : null;
        // Taken once: a later visit must not put this read over a newer one.
        await forgetRoundJob(its);
        setJob(null);
        told.current(job);
        if (text) load([{ source: job.host, text }]);
      } catch {
        // The next visit takes it.
        taken.current = '';
      }
    })();
  }, [job, load, mine]);
  const clear = useCallback(() => {
    setJob(null);
    void forgetRoundJob(mine.split(',') as RoundKind[]).catch(() => undefined);
  }, [mine]);
  return { job, refresh, clear };
}

export const RoundJobContext = createContext<RoundJobs | null>(null);
/** Null where StrataProx cannot run anything: then there are only the commands. */
export const useRunning = (): RoundJobs | null => {
  const jobs = useContext(RoundJobContext);
  return canDeploy ? jobs : null;
};

/** Who still runs on a server that should be empty, as it said itself at the last try. */
export const stillOn = (jobs: RoundJobs | null, server: number): string[] =>
  (jobs?.job?.at ?? jobs?.job?.step) === 'empty' &&
  jobs?.job?.server === server &&
  jobs.job.result !== null
    ? stillRunning(jobs.job.output)
    : [];

/** Whether this very step went through. */
export const wentThrough = (jobs: RoundJobs | null, step: RoundJob['step'], server: number) =>
  jobs?.job?.step === step && jobs.job.server === server && jobs.job.result === 'ok';
