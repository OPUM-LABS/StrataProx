// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { useShallow } from 'zustand/react/shallow';
import type { PlanStep } from '../../engine/deploymentPlan.ts';
import { forecastLines } from '../../engine/forecast.ts';
import type { DaySummary } from '../../engine/readHistory.ts';
import type { CheckLine } from '../../engine/verifyServers.ts';
import { hasService } from '../../lib/service.ts';
import { readDays } from '../../lib/serviceApi.ts';
import { useEffect, useMemo, useState } from 'react';
import { useDeploymentPlan } from '../../engine/useDeploymentPlan.ts';
import { useEvaluation } from '../../engine/useEvaluation.ts';
import { useLocale } from '../../i18n/index.ts';
import { liveWarnings, operationOf, problemsOf, type Operation } from '../../lib/operation.ts';
import { endsDue } from '../../lib/fileEnds.ts';
import { datedRoutines } from '../../lib/agreed.ts';
import { dueNow, localDay, tasksOf, type Routine } from '../../lib/routines.ts';
import { useConnections } from '../../store/connections.ts';
import { useProjectEnds } from '../../store/fileEnds.ts';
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
  const services = useProject((s) => s.services);
  const guests = useProject((s) => s.guests);
  const updateRound = useProject((s) => s.updateRound);
  const nicRound = useProject((s) => s.nicRound);
  const riskAcceptances = useProject((s) => s.riskAcceptances);
  const locale = useLocale();
  const now = useNow();
  return useMemo(() => {
    // A read made just now is newer than the last tick of the clock.
    const at = Math.max(now, ...Object.values(servers).map((f) => Date.parse(f.collectedAt) || 0));
    return operationOf(
      { config, servers, change, asRuns, checklistState, backupServer, services, guests, updateRound, nicRound, riskAcceptances }, // prettier-ignore
      at,
      locale,
    );
  }, [config, servers, change, asRuns, checklistState, backupServer, services, guests, updateRound, nicRound, riskAcceptances, now, locale]); // prettier-ignore
}

/** When a later attempt to read the cluster failed: what the last read said may not hold any more. */
export function useFailedRead(readAt: string): string | undefined {
  const { state } = useConnections();
  const follows = useProject((s) => s.follows ?? null);
  const at = state?.servers.find((s) => s.id === follows)?.error?.at;
  return at && Date.parse(at) > (Date.parse(readAt) || 0) ? at : undefined;
}

/**
 * Whether what the pages show still holds: it was not read for long, or the last attempt failed.
 * `at`: when it was so.
 */
export function useDoubt(): { at: string; doubt: boolean } {
  const { readAt, stale } = useClusterState();
  const failed = useFailedRead(readAt);
  return { at: readAt, doubt: readAt !== '' && (stale || failed !== undefined) };
}

/** The nights the service keeps of the connected cluster; empty without it. */
export function useKeptDays(): DaySummary[] {
  const follows = useProject((s) => s.follows ?? null);
  const [kept, setKept] = useState<{ id: string; days: DaySummary[] } | null>(null);
  useEffect(() => {
    if (!hasService || !follows) return;
    let gone = false;
    readDays(follows).then(
      (days) => !gone && setKept({ id: follows, days }),
      // The history of the servers says what is wrong.
      () => undefined,
    );
    return () => {
      gone = true;
    };
  }, [follows]);
  return kept && kept.id === follows ? kept.days : NO_DAYS;
}
const NO_DAYS: DaySummary[] = [];

/** What the nights tell: storages that will be full soon, and disks that are slow again and again. */
export function useForecast(): CheckLine[] {
  const days = useKeptDays();
  const locale = useLocale();
  return useMemo(() => forecastLines(days, locale), [days, locale]);
}

/** The tasks of the open project, from the steps of its plan for the operation. */
export function useTasksOf(steps: PlanStep[]): Routine[] {
  const of = useProject(useShallow(({ routinesDone, taskLog, handover }) => ({ routinesDone, taskLog, handover }))); // prettier-ignore
  const today = localDay(new Date(useNow()));
  return useMemo(() => tasksOf(of, steps, today), [of, steps, today]);
}

export function useRoutines(): Routine[] {
  const plan = useDeploymentPlan(true);
  return useTasksOf(plan.operate);
}

/** Accepted risks and agreed points with a day, as tasks. */
export function useDatedRoutines(): Routine[] {
  const { findings } = useEvaluation(undefined, true);
  const locale = useLocale();
  const now = useNow();
  const project = useProject((s) => s);
  return useMemo(() => datedRoutines(project, findings, new Date(now), locale), [project, findings, now, locale]); // prettier-ignore
}

/** What waits on the Operation page: routines that are due, and what a recent read found wrong. */
export function useAttention(): { due: number; problems: number } {
  const state = useClusterState();
  const ends = endsDue(useProjectEnds(), localDay(new Date(useNow())));
  const due = dueNow(useRoutines()).length + dueNow(useDatedRoutines()).length + ends.length;
  const { findings } = useEvaluation(undefined, true);
  const problems = problemsOf(state).length + liveWarnings(findings).length;
  return { due, problems: state.stale ? 0 : problems };
}
