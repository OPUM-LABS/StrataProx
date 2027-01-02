// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { LEFT_BEHIND } from '../engine/objections.ts';
import { isDone, type PlanStep } from '../engine/deploymentPlan.ts';
import type { ChangePlan } from '../engine/changePlan.ts';

/** Where an open change stands: the stage whose turn it is, and the one step to do in it. Pure. */
export const CHANGE_STAGES = ['target', 'before', 'change', 'after', 'finish'] as const;
export type ChangeStage = (typeof CHANGE_STAGES)[number];

/** The last step is finishing it in StrataProx, which has a stage and a button of its own. */
export const FINISH_STEP = 'change.after.finish';

export interface ChangeNext {
  stages: {
    id: ChangeStage;
    state: 'done' | 'now' | 'later';
    steps: PlanStep[];
    done: number;
  }[];
  at: ChangeStage;
  /** Null when the target is to be edited, or the change to be finished. */
  step: PlanStep | null;
  /** Steps still to tick before it can be finished. */
  open: number;
}

export function changeNext(
  plan: Pick<ChangePlan, 'before' | 'change' | 'after' | 'unplanned'>,
  ticks: Record<string, boolean>,
  /** Something else is different, such as a VM: there is something to finish without any step. */
  other = false,
): ChangeNext {
  const of: Record<ChangeStage, PlanStep[]> = {
    target: [],
    before: plan.before,
    change: plan.change,
    after: plan.after.filter((s) => s.id !== FINISH_STEP),
    finish: [],
  };
  const isOpen = (s: PlanStep) => !isDone(ticks, s.key);
  const nothing = plan.change.length === 0 && plan.unplanned.length === 0;
  const at: ChangeStage = nothing
    ? other
      ? 'finish'
      : 'target'
    : ((['before', 'change', 'after'] as const).find((id) => of[id].some(isOpen)) ?? 'finish');
  const now = CHANGE_STAGES.indexOf(at);
  return {
    stages: CHANGE_STAGES.map((id, i) => ({
      id,
      state: i < now ? 'done' : i === now ? 'now' : 'later',
      steps: of[id],
      done: of[id].filter((s) => !isOpen(s)).length,
    })),
    at,
    step: of[at].find(isOpen) ?? null,
    open: nothing ? 0 : Object.values(of).flat().filter(isOpen).length,
  };
}

/**
 * The ticks without those the last read says something against: what is not there is not done. That
 * the cluster is well is said beside its step only, as an older fault would hold up every change; what
 * this one has left behind, such as `noout`, does.
 */
export const believed = (
  ticks: Record<string, boolean>,
  against: Record<string, string>,
): Record<string, boolean> => {
  const not = Object.keys(against).filter(
    (k) => k !== 'change.after.health' || LEFT_BEHIND in against,
  );
  return not.length === 0 ? ticks : { ...ticks, ...Object.fromEntries(not.map((k) => [k, false])) };
};
