// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { builtConfig } from '../../engine/asBuilt.ts';
import { ArrowLeft, ArrowRight, FileText } from 'lucide-react';
import { useMemo, useRef, type ReactNode } from 'react';
import { useT } from '../../i18n/index.ts';
import type { WizardStep } from '../../lib/hashNav.ts';
import { isInUse, isRepairing, isSettled } from '../../lib/inUse.ts';
import { LateEdits } from '../../lib/lateEdits.ts';
import { TopologyPanel } from '../topology/TopologyPanel.tsx';
import { Button } from '../ui/Button.tsx';
import { FoldAll } from '../ui/FoldAll.tsx';
import { useNetworkPlan } from '../../engine/useNetworkPlan.ts';
import { useProject } from '../../store/projectStore.ts';
import { useExpert } from '../../lib/expert.ts';
import { SectionInfoContext } from '../ui/sectionInfo.ts';
import { ShortContext } from '../ui/short.ts';
import { sectionInfos } from './sectionInfos.ts';
import { DesignInUse } from '../change/DesignInUse.tsx';
import { DeploymentDrift } from './DeploymentDrift.tsx';
import { DesignSummary } from './DesignSummary.tsx';
import { StepStatus } from './StepStatus.tsx';
import { FrameBadges } from './FrameBadges.tsx';
import { STEP_META } from './steps.ts';
import { useFieldMarks } from './useFieldMarks.ts';
import { useNetStart } from './useNetStart.ts';

interface StepLayoutProps {
  step: WizardStep;
  onNavigate: (step: WizardStep) => void;
  onFinish: () => void;
  children: ReactNode;
}

export function StepLayout({ step, onNavigate, onFinish, children }: StepLayoutProps) {
  const steps = STEP_META;
  const index = Math.max(
    0,
    steps.findIndex((s) => s.id === step),
  );
  const meta = steps[index]!;
  const prev = steps[index - 1];
  const next = steps[index + 1];
  const t = useT();
  const expert = useExpert();
  const root = useRef<HTMLDivElement>(null);
  useFieldMarks(root);
  const config = useProject((s) => s.config);
  const plan = useNetworkPlan();
  const deployed = useProject((s) => s.deployed);
  const start = useNetStart();
  const infos = useMemo(
    () => sectionInfos(builtConfig(config, { deployed }), plan, t),
    [config, deployed, plan, t],
  );

  /** Set up: there is nothing to go through step by step any more. */
  const inUse = useProject(isInUse);
  const settled = useProject((s) => s.deployed?.complete === true && !s.change);
  /** Every edit is asked about. */
  const asks = useProject((s) => isSettled(s) || isRepairing(s));
  return (
    <LateEdits value={asks}>
      <div ref={root} className="relative flex flex-col gap-5">
        <header className="flex flex-wrap items-end justify-between gap-3">
          <div className="min-w-0">
            <p className="font-mono text-xs text-accent-700 dark:text-accent-400">
              {t.common.stepOf(index + 1, steps.length)}
            </p>
            <h1 className="mt-1 text-2xl font-semibold tracking-tight">
              {t.common.steps[meta.id].title}
            </h1>
            {!expert && (
              <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
                {step === 'network' && start ? t.netStart.intro : t.wizard.guide.intro[meta.id]}
              </p>
            )}
          </div>
          <FoldAll />
        </header>

        <DesignInUse />
        <DeploymentDrift />
        {!settled && <StepStatus step={step} onNavigate={onNavigate} onFinish={onFinish} />}
        {/* A new plan of the network begins with questions; the picture follows them (NetworkStep.tsx). */}
        {!(step === 'network' && start) && <TopologyPanel step={step} />}
        <FrameBadges root={root} />

        <div className="flex flex-col gap-4">
          <SectionInfoContext value={infos}>
            <ShortContext value={expert}>{children}</ShortContext>
          </SectionInfoContext>
          {/* Of a cluster in use, the column on the left and each page say it already. */}
          {!next && !inUse && <DesignSummary infos={infos} />}
        </div>

        <footer className="flex items-center justify-between gap-3 pt-2">
          {prev ? (
            <Button icon={<ArrowLeft className="h-4 w-4" />} onClick={() => onNavigate(prev.id)}>
              {t.common.steps[prev.id].title}
            </Button>
          ) : (
            <span />
          )}
          {next ? (
            <Button variant="primary" onClick={() => onNavigate(next.id)}>
              {t.common.steps[next.id].title}
              <ArrowRight className="h-4 w-4" />
            </Button>
          ) : (
            <Button variant="primary" icon={<FileText className="h-4 w-4" />} onClick={onFinish}>
              {t.common.viewDeploymentPlan}
            </Button>
          )}
        </footer>
      </div>
    </LateEdits>
  );
}
