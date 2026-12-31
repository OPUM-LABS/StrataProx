import { planNetwork } from '../../engine/networkGenerator.ts';
import { verifyServers } from '../../engine/verifyServers.ts';
import { runningState } from '../../lib/operation.ts';
import { checkSummary } from '../output/checkSummary.ts';
import { useMemo } from 'react';
import { readiness } from '../../engine/readiness.ts';
import { useEvaluation } from '../../engine/useEvaluation.ts';
import type { CheckLine } from '../../engine/verifyServers.ts';
import { useT } from '../../i18n/index.ts';
import { endsDue } from '../../lib/fileEnds.ts';
import { liveWarnings, problemsOf, unknownOf } from '../../lib/operation.ts';
import { openRounds } from '../../lib/openRounds.ts';
import { lastFinished } from '../../model/schema.ts';
import { reviewDue } from '../../lib/risks.ts';
import { dueNow, localDay } from '../../lib/routines.ts';
import { hasService } from '../../lib/service.ts';
import { withFresh } from '../../lib/sinceThen.ts';
import { byUrgency, verdictOf } from '../../lib/verdict.ts';
import { useActivity } from '../../store/activity.ts';
import { useProjectEnds } from '../../store/fileEnds.ts';
import { pickProjectData, useProject } from '../../store/projectStore.ts';
import {
  useClusterState,
  useFailedRead,
  useForecast,
  useKeptDays,
  useNow,
  useRoutines,
} from './useOperation.ts';
import { useOperationCounts } from './useOperationCounts.ts';
import { useThen } from './useThen.ts';

/** Everything that decides how the day begins, worked out once for the sentence and the list. */
export function useToday() {
  const routines = useRoutines();
  const state = useClusterState();
  const evaluation = useEvaluation();
  const forecast = useForecast();
  const files = useProjectEnds();
  const failedAt = useFailedRead(state.readAt);
  const then = useThen(useKeptDays(), state.readAt);
  const project = useProject((s) => s);
  const now = useNow();
  const { self } = useActivity();
  const t = useT();
  const counts = useOperationCounts('operation');
  const attacked = counts.security?.attacked ?? 0;
  const { config, servers, change, asRuns } = project;
  /** What of the design is not like that on the servers, each once, as “Servers vs. design” says. */
  const differs = useMemo(() => {
    const runs = runningState({ config, servers, change, asRuns });
    const report = verifyServers(runs.config, planNetwork(runs.config), runs.servers, 'en');
    return checkSummary(report, 0).differs.length;
  }, [config, servers, change, asRuns]);
  return useMemo(() => {
    const today = localDay(new Date(now));
    const due = dueNow(routines);
    /** Contracts and warranties. */
    const ends = endsDue(files, today);
    const holes: CheckLine[] =
      attacked > 0
        ? [{ state: 'fail', help: 'attacked', text: t.output.operation.glance.attacked(attacked) }]
        : [];
    // Whether a hole is new, no kept read tells.
    const problems = byUrgency([
      ...withFresh([...problemsOf(state), ...forecast], then?.matters ?? null),
      ...holes,
    ]);
    const warnings = liveWarnings(evaluation.findings);
    const ready = readiness(pickProjectData(project), { now, service: hasService, self });
    const risks = evaluation.findings.filter((f) => reviewDue(f, today));
    const unknown = unknownOf(state).length;
    const news = then && { day: then.day, count: problems.filter((l) => l.fresh).length };
    const doubt = state.readAt === '' || state.stale || failedAt !== undefined;
    const last = lastFinished(project.history);
    /** The change that was finished after the servers were read: what they told is from before it. */
    const before = last && state.readAt !== '' && Date.parse(last.finishedAt) > Date.parse(state.readAt) ? last.name : null; // prettier-ignore
    return {
      counts,
      ...{
        state,
        evaluation,
        failedAt,
        due,
        ends,
        problems,
        warnings,
        ready,
        risks,
        unknown,
        doubt,
        before,
        differs: before === null ? differs : 0,
        /** What the newest read found that the one of the day before did not. */
        news: doubt ? null : news,
      },
      undated: routines.filter((r) => !due.includes(r) && r.state === 'never').length,
      rounds: openRounds(project),
      verdict: verdictOf({
        ...{ problems, warnings: warnings.length, unknown, doubt },
        due: due.length + risks.length + ends.length,
      }),
    };
  }, [
    routines,
    files,
    state,
    evaluation,
    forecast,
    failedAt,
    project,
    now,
    self,
    attacked,
    counts,
    then,
    t,
    differs,
  ]);
}
export type Day = ReturnType<typeof useToday>;
