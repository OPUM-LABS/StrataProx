// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { isDone, type DeploymentPlan, type PlanStep } from '../engine/deploymentPlan.ts';

/**
 * Where the whole plan stands: which stage is done, which one is next, and the one thing to do
 * there. Steps the check proves belong to Verify, where it runs.
 */
export const GUIDED_STAGES = ['prepare', 'node', 'cluster', 'verify', 'operate'] as const;
/** `operate` is no stage of the plan any more, but the page it leads to. */
export type GuidedStage = (typeof GUIDED_STAGES)[number];
/** `open`: passed, with something left in it. */
export type StageState = 'done' | 'now' | 'later' | 'open';

export type PlanTask =
  | { kind: 'step'; step: PlanStep }
  | { kind: 'script'; script: 'server' | 'cluster' | 'pbs'; node: number }
  /** The guide of the deployment tells what. */
  | { kind: 'deploy' }
  | { kind: 'check' }
  /** Steps that were done and no longer pass the check. */
  | { kind: 'failing'; keys: string[] }
  /** All is set up; routines are due. */
  | { kind: 'due'; keys: string[] }
  | { kind: 'done' };

export interface PlanNext {
  stages: { id: GuidedStage; state: StageState }[];
  at: GuidedStage | null;
  task: PlanTask;
}

export interface PlanNextInput {
  plan: DeploymentPlan;
  ticks: Record<string, boolean>;
  fromApp: boolean;
  /** A deployment from the app is open: its own guide tells what to do, to its end. */
  deployment: boolean;
  /** One has ended with everything done. */
  deployed?: boolean;
  /** Step keys the last read shows as not done. */
  failing: string[];
  /** Keys of the tests that did not pass: the others come first. */
  failedTests?: string[];
  /** Keys of the routines that are due. */
  due?: string[];
}

export function planNext({
  plan,
  ticks,
  fromApp,
  deployment,
  deployed = false,
  failing,
  failedTests = [],
  due = [],
}: PlanNextInput): PlanNext {
  const ticked = (s: PlanStep) => isDone(ticks, s.key);
  const isCheck = (s: PlanStep) => s.kind === 'check';
  const own = (steps: PlanStep[]) => steps.filter((s) => !isCheck(s));
  const node = own(plan.perNode.flat());
  const formed = plan.cluster
    .filter((s) => s.id === 'cluster.create' || s.id === 'cluster.join')
    .every(ticked);
  // Ended, the deployment is gone; then the ticks tell that it was there.
  const setUp = fromApp
    ? deployment
      ? // Its last step is to end it: until then its key is on the servers.
        false
      : deployed || (node.every(ticked) && formed)
    : node.every(ticked);
  const steps: Record<GuidedStage, PlanStep[]> = {
    prepare: plan.prepare,
    node,
    cluster: own(plan.cluster),
    verify: [...plan.perNode.flat(), ...plan.cluster].filter(isCheck).concat(plan.verify),
    // What waits for the first guest keeps nobody from handing over.
    operate: plan.operate.filter((s) => !s.waits || ticked(s)),
  };
  const done = (id: GuidedStage) => (id === 'node' ? setUp : steps[id].every(ticked));

  const broken = failing.filter((k) =>
    [...steps.node, ...steps.cluster, ...steps.verify].some((s) => s.key === k && ticked(s)),
  );
  const begun = deployment || node.some(ticked);
  const at: GuidedStage | null = !setUp
    ? begun || done('prepare')
      ? 'node'
      : 'prepare'
    : broken.length > 0
      ? 'verify'
      : ((['cluster', 'verify', 'operate', 'prepare'] as const).find((id) => !done(id)) ?? null);

  const task = ((): PlanTask => {
    if (at === null) return due.length > 0 ? { kind: 'due', keys: due } : { kind: 'done' };
    if (setUp && broken.length > 0) return { kind: 'failing', keys: broken };
    if (at === 'node' && fromApp) return { kind: 'deploy' };
    const left = steps[at].filter((s) => !ticked(s));
    // One that failed is made up for before the next one takes something else away.
    const step = left.find((s) => failedTests.includes(s.key)) ?? left[0]!;
    if (step.kind === 'check') return { kind: 'check' };
    // From the app a script has run; what it left open is a step like the others.
    if (step.kind === 'script' && !fromApp) {
      if (at === 'node')
        return {
          kind: 'script',
          script: 'server',
          node: plan.perNode.findIndex((l) => l.includes(step)) + 1,
        };
      const pbs = step.script === plan.pbsScript?.filename;
      return { kind: 'script', script: pbs ? 'pbs' : 'cluster', node: 1 };
    }
    return { kind: 'step', step };
  })();

  const here = at ? GUIDED_STAGES.indexOf(at) : GUIDED_STAGES.length;
  return {
    at,
    task,
    stages: GUIDED_STAGES.map((id, i) => ({
      id,
      state: id === at ? 'now' : done(id) ? 'done' : i < here ? 'open' : 'later',
    })),
  };
}

/** What a step is called; one the plan does not have any more by its key. */
export const stepTitleIn = (plan: DeploymentPlan, key: string): string =>
  [...[plan.prepare, plan.perNode.flat(), plan.cluster, plan.verify, plan.operate]]
    .flat()
    .find((s) => s.key === key)?.title ?? key;
