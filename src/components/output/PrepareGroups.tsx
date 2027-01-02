// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import type { ReactNode } from 'react';
import {
  isDone,
  PREPARE_GROUPS,
  prepareGroup,
  type PlanStep,
  type PrepareGroup,
} from '../../engine/deploymentPlan.ts';
import { useT } from '../../i18n/index.ts';
import { useProject } from '../../store/projectStore.ts';
import { StepCircle } from '../ui/StepGuide.tsx';
import { PlanSteps } from './PlanSteps.tsx';

/** The preparation in its three parts. They can go on side by side, so nothing is locked. */
export function PrepareGroups({
  steps,
  install,
  unanswered,
}: {
  steps: PlanStep[];
  /** The question and the values of the installation; missing once all servers have it. */
  install: ReactNode;
  /** How the servers get installed was not said yet. */
  unanswered: boolean;
}) {
  const v = useT().output.view;
  const ticks = useProject((s) => s.checklistState);
  const of = (g: PrepareGroup) => steps.filter((s) => prepareGroup(s) === g);
  const groups = PREPARE_GROUPS.filter((g) => of(g).length > 0 || (g === 'install' && install));
  return groups.map((g, i) => {
    const own = of(g);
    const done = own.filter((s) => isDone(ticks, s.key)).length;
    const complete = own.length > 0 && done === own.length;
    return (
      <section key={g} aria-labelledby={`plan-group-${g}`} className="flex flex-col gap-4">
        <div className="mt-2 flex items-center gap-3">
          <StepCircle state={complete ? 'done' : 'later'}>{i + 1}</StepCircle>
          <h2 id={`plan-group-${g}`} className="text-lg font-semibold">
            {v.groups[g]}
          </h2>
          {own.length > 0 && !(g === 'install' && unanswered) && (
            <span className="text-sm text-slate-600 dark:text-slate-400">
              {v.progress(done, own.length)}
            </span>
          )}
        </div>
        {g === 'install' && install}
        {g === 'install' && (unanswered || own.length === 0) ? (
          <p className="text-sm">{unanswered ? v.groups.first : v.groups.inApp}</p>
        ) : (
          <PlanSteps steps={own} level={3} />
        )}
      </section>
    );
  });
}
