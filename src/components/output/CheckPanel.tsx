// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { useMemo } from 'react';
import { isDone } from '../../engine/deploymentPlan.ts';
import { useDeploymentPlan } from '../../engine/useDeploymentPlan.ts';
import { useT } from '../../i18n/index.ts';
import { useProject } from '../../store/projectStore.ts';
import type { DeploymentLink } from '../service/useDeployment.ts';
import { Button } from '../ui/Button.tsx';
import { FormSection } from '../ui/FormSection.tsx';
import { useNow } from '../operation/useOperation.ts';
import { CheckResult } from './CheckResult.tsx';
import { checkSummary } from './checkSummary.ts';
import { ReadAgain } from './ReadAgain.tsx';
import { useVerifyReport } from './useVerifyReport.ts';

/**
 * Check the setup by reading the servers again (PLAN.md v1.5 item 3): first whether they match
 * the plan and what does not. With a deployment from the app its key reads them, otherwise the
 * connected server or the collector.
 */
export function CheckPanel({
  link,
  onServers,
}: {
  link: DeploymentLink;
  /** To the page of the deployment, to unlock its key. */
  onServers: () => void;
}) {
  const t = useT();
  const c = t.output.check;
  const now = useNow();
  const state = useProject((s) => s.checklistState);
  const setStep = useProject((s) => s.setChecklistStep);
  const plan = useDeploymentPlan();
  const report = useVerifyReport();

  const titles = useMemo(() => {
    const m = new Map<string, string>();
    plan.prepare.concat(plan.cluster, plan.verify).forEach((s) => m.set(s.key, s.title));
    plan.perNode.forEach((steps, i) =>
      steps.forEach((s) => {
        const host = plan.nodes[i]!.hostname;
        m.set(s.key, s.title.includes(host) ? s.title : `${s.title} (${host})`);
      }),
    );
    return m;
  }, [plan]);
  // Passing steps are ticked by themselves; left are those whose tick was taken off.
  const tickable = report.passing.filter((k) => titles.has(k) && !isDone(state, k));
  /** Ticked once, and not as planned any more. */
  const failing = report.failing.filter((k) => titles.has(k) && isDone(state, k));

  const { read, fits } = checkSummary(report, now);

  const deployment = link.state ?? null;

  return (
    <FormSection
      id="plan-check"
      title={c.title}
      description={deployment ? c.introApp : c.intro}
      done={fits}
    >
      <ReadAgain link={link} primary={deployment ? !fits : !read} onServers={onServers} />
      <CheckResult report={report}>
        {failing.length > 0 && <p>{c.failing(failing.map((k) => titles.get(k)!).join(' · '))}</p>}
      </CheckResult>
      {tickable.length > 0 && (
        <div>
          <Button onClick={() => tickable.forEach((k) => setStep(k, true))}>
            {c.tick(tickable.length)}
          </Button>
        </div>
      )}
    </FormSection>
  );
}
