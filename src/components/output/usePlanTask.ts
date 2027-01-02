// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { useTasksOf } from '../operation/useOperation.ts';
import { isTest, prepareGroup } from '../../engine/deploymentPlan.ts';
import { useDeploymentPlan } from '../../engine/useDeploymentPlan.ts';
import { useT } from '../../i18n/index.ts';
import { FILED } from '../../lib/handover.ts';
import { chosenPath } from '../../lib/deployGuide.ts';
import type { OutputTab } from '../../lib/hashNav.ts';
import { planNext, stepTitleIn, type GuidedStage, type PlanTask } from '../../lib/planNext.ts';
import { dueNow } from '../../lib/routines.ts';
import { serverState } from '../../lib/serverState.ts';
import { useProject } from '../../store/projectStore.ts';
import { useOrdered } from './useOrdered.ts';
import { goToField } from '../../lib/focusField.ts';
import { stageText } from './planStages.ts';

/** Opens a stage, or the Operation page, and goes to one of its sections; for a server, with that one chosen. */
export type GoToPlan = (tab: OutputTab | 'operate', section?: string, node?: number) => void;

export interface PlanTaskInput {
  fromApp: boolean;
  /** Steps the last read shows as not done. */
  failing: string[];
  onGo: GoToPlan;
  deployment: boolean;
  /** What the deployment is at, from its own guide. */
  doing?: string | undefined;
  /** Instead of those of the project: with what the last read proves. */
  ticks?: Record<string, boolean>;
}

/** The one next thing of the whole plan in words, and the way there. */
export function usePlanTask({
  fromApp,
  failing,
  onGo,
  deployment,
  doing,
  ticks: given,
}: PlanTaskInput) {
  const t = useT();
  const g = t.output.view.guide;
  const plan = useDeploymentPlan();
  const ticked = useProject((s) => s.checklistState);
  const ticks = given ?? ticked;
  const isCluster = plan.nodes.length > 1;
  const results = useProject((s) => s.testResults);
  const unanswered =
    chosenPath(
      useProject((s) => s.config.install),
      useProject((s) => s.config.meta.mode),
    ) === null;
  const toBuy = useProject((s) => serverState(s.config) === 'planned' && !s.config.meta.running && !Object.entries(s.checklistState).some(([k, done]) => done && k.startsWith('prep.'))); // prettier-ignore
  const { ordered } = useOrdered();
  const failedTests = Object.keys(results ?? {}).filter((k) => results![k]!.result === 'failed');
  const deployed = useProject((s) => s.deployed?.complete === true);
  const due = dueNow(useTasksOf(plan.operate)).map((r) => r.step.key);
  const next = planNext({ deployed, plan, ticks, fromApp, deployment, failing, failedTests, due });
  const stage = (id: GuidedStage) => stageText(t, id, isCluster, fromApp).title;
  const s = t.output.view.script;

  const { title, text, go } = ((
    task: PlanTask,
  ): { title: string; text: string; go: () => void } => {
    const at = next.at ?? 'operate';
    switch (task.kind) {
      case 'done':
        return { title: g.done, text: g.doneText, go: () => onGo('export', 'plan-handover') };
      case 'due': {
        const first = plan.operate.find((x) => x.key === task.keys[0])!;
        return {
          title: task.keys.length === 1 ? first.title : g.due(task.keys.length),
          text: g.dueText,
          go: () => onGo('operate', 'plan-routines'),
        };
      }
      case 'deploy':
        return {
          title: stage('node'),
          text: doing ?? (deployment ? g.deployGoesOn : g.deployStart),
          go: () => onGo('node'),
        };
      case 'failing':
        return {
          title: g.failing(task.keys.length),
          text: g.failingText,
          go: () => onGo('verify', 'plan-check'),
        };
      case 'check':
        return {
          title: t.output.check.title,
          text: g.checkText,
          go: () => onGo('verify', 'plan-check'),
        };
      case 'script': {
        const host = plan.nodes[task.node - 1]!.hostname;
        const [name, section] =
          task.script === 'server'
            ? [s.title(host), `plan-script-${host}`]
            : task.script === 'pbs'
              ? [s.pbsTitle, 'plan-pbs-script']
              : isCluster
                ? [s.clusterTitle(host), 'plan-cluster-script']
                : [s.singleTitle(host), 'plan-single-script'];
        return {
          title: name,
          text: g.inStage(stage(at)),
          go: () => onGo(at, section, task.node),
        };
      }
      case 'step':
        if (fromApp && unanswered && prepareGroup(task.step) === 'install')
          return {
            title: t.service.deploy.guide.path.label,
            text: g.answerIn(stage(at)),
            go: () => onGo(at, 'plan-install'),
          };
        // Nobody can prepare what nobody has bought.
        if (toBuy && ordered && task.step.phase === 'prep')
          return {
            title: t.home.next.ordered.title,
            text: t.home.next.ordered.text,
            go: () => goToField('servers', 'meta.mode'),
          };
        if (toBuy && task.step.phase === 'prep')
          return {
            title: g.orderFirst,
            text: t.home.next.toOrder.text,
            go: () => onGo('order'),
          };
        if (task.step.every || task.step.own)
          return {
            title: task.step.title,
            text: g.routineText,
            go: () => onGo(at, 'plan-routines'),
          };
        // The last line of the list for the handover: what comes before it stands there too.
        if (task.step.id === FILED)
          return {
            title: t.output.export.handover.title,
            text: t.output.export.handover.text,
            go: () => onGo('export', 'plan-handover'),
          };
        if (isTest(task.step))
          return {
            title: task.step.title,
            text: failedTests.includes(task.step.key) ? g.testAgain : g.testText,
            go: () => onGo(at, 'plan-tests'),
          };
        return {
          title: task.step.title,
          text: task.step.kind === 'script' ? g.leftOut : g.inStage(stage(at)),
          go: () =>
            onGo(
              at,
              task.step.kind === 'script'
                ? fromApp
                  ? 'plan-left'
                  : 'plan-by-app'
                : `plan-${task.step.key}`,
              Number(task.step.key.split('@')[1] ?? 1),
            ),
        };
    }
  })(next.task);
  const stepTitle = (key: string) => stepTitleIn(plan, key);
  return { stepTitle, at: next.at, stages: next.stages, task: next.task, title, text, go, stage };
}
