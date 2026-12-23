import { useEffect, useMemo, useState } from 'react';
import { useDeploymentPlan } from '../../engine/useDeploymentPlan.ts';
import { useEvaluation } from '../../engine/useEvaluation.ts';
import { useLocale } from '../../i18n/index.ts';
import { liveWarnings, operationOf, problemsOf, type Operation } from '../../lib/operation.ts';
import { riskRoutines } from '../../lib/risks.ts';
import { dueNow, localDay, routinesOf, type Routine } from '../../lib/routines.ts';
import { useProject } from '../../store/projectStore.ts';

const MINUTE = 60_000;

/** The time, moving on while the page stays open, so that what falls due shows without a reload. */
export function useNow(): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 5 * MINUTE);
    return () => window.clearInterval(timer);
  }, []);
  return now;
}

/** How the cluster is from its last read. */
export function useClusterState(): Operation {
  const config = useProject((s) => s.config);
  const servers = useProject((s) => s.servers);
  const change = useProject((s) => s.change);
  const asRuns = useProject((s) => s.asRuns);
  const checklistState = useProject((s) => s.checklistState);
  const backupServer = useProject((s) => s.backupServer);
  const locale = useLocale();
  const now = useNow();
  return useMemo(() => {
    // A read made just now is newer than the last tick of the clock.
    const at = Math.max(now, ...Object.values(servers).map((f) => Date.parse(f.collectedAt) || 0));
    return operationOf(
      { config, servers, change, asRuns, checklistState, backupServer },
      at,
      locale,
    );
  }, [config, servers, change, asRuns, checklistState, backupServer, now, locale]);
}

export function useRoutines(): Routine[] {
  const plan = useDeploymentPlan();
  const done = useProject((s) => s.routinesDone);
  const log = useProject((s) => s.taskLog);
  const today = localDay(new Date(useNow()));
  return useMemo(() => routinesOf(plan.operate, done, today, log), [plan, done, today, log]);
}

/** Accepted risks with a day to look at them again, as tasks. */
export function useRiskRoutines(): Routine[] {
  const { findings } = useEvaluation();
  const locale = useLocale();
  const today = localDay(new Date(useNow()));
  return useMemo(() => riskRoutines(findings, today, locale), [findings, today, locale]);
}

/** What waits on the Operation page: routines that are due, and what a recent read found wrong. */
export function useAttention(): { due: number; problems: number } {
  const state = useClusterState();
  const due = dueNow(useRoutines()).length + dueNow(useRiskRoutines()).length;
  const { findings } = useEvaluation();
  const problems = problemsOf(state).length + liveWarnings(findings).length;
  return { due, problems: state.stale ? 0 : problems };
}
