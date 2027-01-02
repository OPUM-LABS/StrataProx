// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { isDone, type DeploymentPlan, type PlanStep } from '../engine/deploymentPlan.ts';
import { scriptOfDesign, type ScriptStep } from '../engine/scriptOfDesign.ts';
import type { SetupScript } from '../engine/setupScript.ts';
import type { ProjectConfig, ProjectData } from '../model/schema.ts';

/**
 * A deployment by hand: StrataProx cannot see a script run, but somebody ticks its steps. What the
 * design was then is kept, so that an edit after it can say which scripts have to run again. Pure.
 */

export interface HandScript {
  /** In `ProjectData.ranWith`. */
  key: string;
  step: ScriptStep;
  index: number;
  host: string;
  script: SetupScript;
  /** The steps it carries out. */
  steps: PlanStep[];
}

export function handScripts(plan: DeploymentPlan): HandScript[] {
  const of = (steps: PlanStep[], script: SetupScript) =>
    steps.filter((s) => s.script === script.filename);
  return [
    ...plan.nodes.map((n, i): HandScript => {
      const script = plan.scripts[i]!;
      return {
        ...{ key: `setup@${n.index}`, step: 'setup', index: n.index, host: n.hostname, script },
        steps: of(plan.perNode[i]!, script),
      };
    }),
    ...(plan.pbsScript
      ? [
          {
            ...{ key: 'backup', step: 'backup' as const, index: 0, host: '' },
            ...{ script: plan.pbsScript, steps: of(plan.cluster, plan.pbsScript) },
          },
        ]
      : []),
    {
      ...{ key: 'cluster', step: 'cluster', index: 0, host: plan.nodes[0]!.hostname },
      ...{ script: plan.clusterScript, steps: of(plan.cluster, plan.clusterScript) },
    },
  ];
}

type Ticks = Record<string, boolean>;
type RanWith = NonNullable<ProjectData['ranWith']>;
export const hasRun = (s: HandScript, ticks: Ticks): boolean =>
  s.steps.length > 0 && s.steps.every((x) => isDone(ticks, x.key));

/**
 * The record after ticks have changed; the same object when nothing is new. A script whose last
 * open step was ticked has just run, `before` tells which were through already.
 */
export function noted(
  scripts: readonly HandScript[],
  ticks: Ticks,
  config: ProjectConfig,
  ranWith: RanWith,
  before: ReadonlySet<string>,
): RanWith {
  let next = ranWith;
  for (const s of scripts) {
    const had = next[s.key];
    if (hasRun(s, ticks)) {
      if (had !== undefined && before.has(s.key)) continue;
      const now = scriptOfDesign(config, s.step, s.index);
      if (now !== had) next = { ...next, [s.key]: now };
    } else if (had !== undefined && !s.steps.some((x) => isDone(ticks, x.key))) {
      // Set up again from the beginning.
      next = { ...next };
      delete next[s.key];
    }
  }
  return next;
}

/** The scripts the design has changed since they ran. */
export const toRunAgain = (
  scripts: readonly HandScript[],
  config: ProjectConfig,
  ranWith: RanWith | undefined,
): HandScript[] =>
  scripts.filter((s) => {
    const had = ranWith?.[s.key];
    return had !== undefined && had !== scriptOfDesign(config, s.step, s.index);
  });
