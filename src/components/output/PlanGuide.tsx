// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { useT } from '../../i18n/index.ts';
import type { Guide as DeployGuide } from '../../lib/deployGuide.ts';
import { StepGuide } from '../ui/StepGuide.tsx';
import { usePlanTask, type GoToPlan } from './usePlanTask.ts';

interface PlanGuideProps {
  fromApp: boolean;
  /** Steps the last read shows as not done. */
  failing: string[];
  onGo: GoToPlan;
}

/** Where the whole plan stands, on its first page: the one next thing across all stages. */
export function PlanGuide({ guide, ...props }: PlanGuideProps & { guide: DeployGuide | null }) {
  const t = useT().service.deploy.guide;
  if (!guide) return <Guide deployment={false} {...props} />;
  // The step of the deployment's own guide, for the stage that sets up the servers.
  const step = guide.steps.findIndex((s) => s.state === 'now');
  const { id } = guide.steps[step]!;
  const what = id === 'install' ? t.steps.install : t.actions[guide.action].title(guide.host);
  return <Guide deployment doing={t.stepOf(step + 1, guide.steps.length, what)} {...props} />;
}

function Guide({ doing, ...input }: PlanGuideProps & { deployment: boolean; doing?: string }) {
  const t = useT();
  const g = t.output.view.guide;
  const { onGo } = input;
  const { stages, task, title: what, text, go, stage } = usePlanTask({ doing, ...input });
  const title = task.kind === 'done' ? what : g.now(what);
  const open = stages.filter((x) => x.state === 'open');
  return (
    <StepGuide
      title={g.title}
      steps={stages.map((x) => ({
        ...x,
        label: stage(x.id),
        note: x.state === 'open' ? g.open : undefined,
      }))}
      now={{ title, text }}
      go={go}
      away
    >
      {open.length > 0 && (
        <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
          {g.stillOpen}
          {open.map((x) => (
            <button
              key={x.id}
              type="button"
              onClick={() => onGo(x.id)}
              className="cursor-pointer font-medium text-accent-700 underline underline-offset-2 focus-visible:outline-2 focus-visible:outline-accent-500 dark:text-accent-400"
            >
              {stage(x.id)}
            </button>
          ))}
        </p>
      )}
    </StepGuide>
  );
}
