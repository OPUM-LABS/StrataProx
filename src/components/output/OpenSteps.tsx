// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { useDeploymentPlan } from '../../engine/useDeploymentPlan.ts';
import { goToStep } from '../../lib/goToStep.ts';
import { openSteps, openVerify, type OpenStep } from '../../lib/handover.ts';
import { useProject } from '../../store/projectStore.ts';
import type { GoToPlan } from './usePlanTask.ts';

/** Every step of the plan that is not ticked, by name: nobody has to look for it. */
export function OpenSteps({
  onGo,
  tests = false,
}: {
  onGo: GoToPlan;
  /** Only the tests of the Verify stage, only what comes before them (default), or all there is. */
  tests?: boolean | 'all';
}) {
  const plan = useDeploymentPlan();
  const ticks = useProject((s) => s.checklistState);
  const open =
    tests === 'all'
      ? [...openSteps(plan, ticks, false), ...openVerify(plan, ticks)]
      : openSteps(plan, ticks, tests);
  if (open.length === 0) return null;
  const go = ({ stage, step, node }: OpenStep) => {
    goToStep(stage, step.key);
    // Of one server: only its steps are on the page.
    onGo(stage, undefined, node);
  };
  return (
    <ul className={`gap-x-8 text-sm ${open.length > 8 ? 'md:columns-2' : ''}`}>
      {open.map((o) => (
        <li key={o.step.key} className="break-inside-avoid pb-1">
          <button
            type="button"
            onClick={() => go(o)}
            className="cursor-pointer text-left font-medium text-accent-700 underline underline-offset-2 focus-visible:outline-2 focus-visible:outline-accent-500 dark:text-accent-400"
          >
            {o.host && !o.step.title.includes(o.host)
              ? `${o.step.title} (${o.host})`
              : o.step.title}
          </button>
        </li>
      ))}
    </ul>
  );
}
