// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { useDeploymentPlan } from '../../engine/useDeploymentPlan.ts';
import { useT } from '../../i18n/index.ts';
import { useProjectEnds } from '../../store/fileEnds.ts';
import { EndingFiles } from '../files/EndingFiles.tsx';
import { FormSection } from '../ui/FormSection.tsx';
import { PlanSteps } from '../output/PlanSteps.tsx';
import { OperationPage } from './OperationPage.tsx';
import { TaskLogTable } from './TaskLogTable.tsx';
import { Tasks } from './Tasks.tsx';
import { useDatedRoutines, useRoutines } from './useOperation.ts';

/** What comes round again and what is done once, how to be reminded, and what was done. */
export function TasksView() {
  const plan = useDeploymentPlan();
  const routines = useRoutines();
  const risks = useDatedRoutines();
  const ends = useProjectEnds();
  const t = useT();
  const once = plan.operate.filter((s) => !s.every && !s.own);
  return (
    <OperationPage title={t.output.view.routines.title} intro={t.output.operation.tasksText}>
      <Tasks routines={routines} rest={routines} risks={risks} />
      {ends.length > 0 && (
        <FormSection id="op-ends" title={t.files.ends.title}>
          <EndingFiles files={ends} />
        </FormSection>
      )}
      {once.length > 0 && (
        <section
          id="op-once"
          aria-labelledby="plan-once"
          className="flex scroll-mt-[calc(var(--header-h,4rem)+1rem)] flex-col gap-4"
        >
          <h2 id="plan-once" className="text-lg font-semibold">
            {t.output.view.routines.once}
          </h2>
          <PlanSteps steps={once} level={3} logged />
        </section>
      )}
      <TaskLogTable />
    </OperationPage>
  );
}
