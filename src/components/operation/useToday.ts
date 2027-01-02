// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { halfDone } from '../../lib/projectHome.ts';
import { readBeforeChange } from '../../lib/readBefore.ts';
import { checkSummary } from '../output/checkSummary.ts';
import { useMemo } from 'react';
import { readiness } from '../../engine/readiness.ts';
import { useEvaluation } from '../../engine/useEvaluation.ts';
import type { CheckLine } from '../../engine/verifyServers.ts';
import { useT } from '../../i18n/index.ts';
import { isAgreed } from '../../lib/agreed.ts';
import { endsDue } from '../../lib/fileEnds.ts';
import { besideDesign, liveWarnings, problemsOf, unknownOf } from '../../lib/operation.ts';
import { openRounds } from '../../lib/openRounds.ts';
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
  useDatedRoutines,
  useRoutines,
} from './useOperation.ts';
import { useOperationCounts } from './useOperationCounts.ts';
import { useRunning } from './useRunning.ts';
import { useThen } from './useThen.ts';

/** Everything that decides how the day begins, worked out once for the sentence and the list. */
export function useToday() {
  const routines = useRoutines();
  const dated = useDatedRoutines();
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
  /** What of the design is not like that on the servers, each once, as “Servers vs. design” says. */
  const known = useRunning();
  // That a server is off stands on top already, as what it is.
  const differs = useMemo(() => checkSummary(besideDesign(known, 'en'), 0).differs.filter((l) => !l.offline).length, [known]); // prettier-ignore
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
    /** What was agreed at the handover, and its day has come. */
    const agreed = dueNow(dated.filter(isAgreed));
    const risks = evaluation.findings.filter((f) => reviewDue(f, today));
    const unknown = unknownOf(state).length;
    const news = then && { day: then.day, count: problems.filter((l) => l.fresh).length };
    const doubt = state.readAt === '' || state.stale || failedAt !== undefined;
    /** The change that was finished after the servers were read: what they told is from before it. */
    const before = readBeforeChange(project);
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
        agreed,
        unknown,
        doubt,
        before,
        differs: before === null ? differs : 0,
        /** What the newest read found that the one of the day before did not. */
        news: doubt ? null : news,
      },
      undated: routines.filter((r) => !due.includes(r) && r.state === 'never').length,
      rounds: openRounds(project),
      half: halfDone(project),
      verdict: verdictOf({
        ...{
          problems,
          warnings: warnings.length,
          critical: evaluation.counts.critical,
          unknown,
          doubt,
        },
        due: due.length + risks.length + ends.length + agreed.length,
      }),
    };
  }, [
    routines,
    dated,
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
