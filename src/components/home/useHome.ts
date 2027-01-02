// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { arrivals } from '../../lib/ordered.ts';
import { useReading } from '../service/useReading.ts';
import { useAwayHost } from '../service/useAway.ts';
import { filedBefore, isHandedOver } from '../../lib/inUse.ts';
import { useShown } from '../../store/asItRuns.ts';
import { countReady } from '../../engine/readiness.ts';
import { useMemo } from 'react';
import { provenKeys } from '../../engine/scriptSteps.ts';
import { useDeploymentPlan } from '../../engine/useDeploymentPlan.ts';
import { useLocale } from '../../i18n/index.ts';
import { useDeployMode } from '../../lib/deployMode.ts';
import { goToElement } from '../../lib/focusField.ts';
import { openPage, toHash } from '../../lib/hashNav.ts';
import { goToPart } from '../../lib/places.ts';
import { projectCard } from '../../lib/projectCard.ts';
import { halfDone, homeFacts, homeOfProject } from '../../lib/projectHome.ts';
import { canDeploy } from '../../lib/service.ts';
import { isUnanswered } from '../../store/newProject.ts';
import { useLibraryIndex } from '../../store/projectLibrary.ts';
import { pickProjectData, useProject } from '../../store/projectStore.ts';
import { useNow } from '../operation/useOperation.ts';
import { useToday } from '../operation/useToday.ts';
import { usePlanTask, type GoToPlan } from '../output/usePlanTask.ts';
import { useVerifyReport } from '../output/useVerifyReport.ts';
import { useDeployments } from '../projects/useDeployments.ts';
import { useOpenItems } from '../wizard/useOpenItems.ts';

const goToPlan: GoToPlan = (tab, section) => {
  if (tab === 'operate') return goToPart(section === 'plan-routines' ? section : 'op-today');
  if (!section) return openPage({ view: 'output', tab });
  goToElement(toHash({ view: 'output', tab }), [`[data-section="${CSS.escape(section)}"]`]);
};

/** Where the deployment plan stands, with what the last read proves: the plan ticks it when it is opened. */
function useWherePlanStands(deploying: boolean) {
  const { config } = useShown();
  const ticked = useProject((s) => s.checklistState);
  const plan = useDeploymentPlan();
  const report = useVerifyReport();
  const ticks = useMemo(() => {
    const keys = [...plan.perNode.flat(), ...plan.cluster].map((s) => s.key);
    const proven = provenKeys(keys, report.passing, null, new Map());
    // What somebody took off by hand stays off.
    return { ...Object.fromEntries(proven.map((k) => [k, true])), ...ticked };
  }, [plan, report, ticked]);
  const mode = useDeployMode();
  return usePlanTask({
    ...{ ticks, failing: report.failing, onGo: goToPlan },
    fromApp: canDeploy && !config.meta.running && mode === 'app',
    deployment: deploying,
  });
}

/** All that the first page of a project shows. */
export function useHome() {
  const live = useProject((s) => s);
  const locale = useLocale();
  const now = useNow();
  const { activeId } = useLibraryIndex();
  const [deployments] = useDeployments();
  const deploying = deployments.some((d) => d.projectId === activeId);
  const design = useOpenItems();
  const day = useToday();
  const plan = useWherePlanStands(deploying);
  const project = useMemo(() => pickProjectData(live), [live]);
  const card = useMemo(
    () => projectCard(project, new Date(now), locale, deploying, day.ends.length),
    [project, now, locale, deploying, day.ends.length],
  );
  const facts = useMemo(() => homeFacts(project, now), [project, now]);
  const reading = useReading('state');
  /** The server it reads through is out for the work on it: nobody can read now. */
  const away = useAwayHost(reading.cluster, reading.cluster?.error ? reading.cluster : undefined);
  const { task } = plan;
  // Its routines are tasks of Operation, which count once they have a date.
  const routine = task.kind === 'step' && !!(task.step.every || task.step.own);
  const home = homeOfProject({
    ...{ state: card.state, inUse: card.inUse, begun: !isUnanswered(project) },
    ...{ problems: day.problems, warnings: day.warnings, rounds: day.rounds },
    ...{ readAt: day.state.readAt, doubt: day.doubt, design },
    counts: day.evaluation.counts,
    failed: day.failedAt !== undefined,
    waits: away !== '',
    before: day.before,
    due: day.due.length + day.risks.length + day.ends.length + day.agreed.length,
    planLeft:
      !project.config.meta.running && task.kind !== 'done' && task.kind !== 'due' && !routine,
    loss: countReady(day.ready),
    refile: filedBefore(project),
    parcels: project.change?.sent && arrivals(project.change.sent, undefined),
    half: halfDone(project),
  });
  /** Set up; what is left is done once in operation, such as the firewall. */
  const once = plan.at === 'operate' || isHandedOver(project);
  return { project, card, facts, day, plan: { ...plan, once }, home };
}
export type HomeData = ReturnType<typeof useHome>;
