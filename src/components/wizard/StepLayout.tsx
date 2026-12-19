import { ArrowLeft, ArrowRight, ChevronsDownUp, ChevronsUpDown, FileText } from 'lucide-react';
import { useRef, type ReactNode } from 'react';
import { useT } from '../../i18n/index.ts';
import { setFolded, useSections } from '../../lib/sections.ts';
import type { WizardStep } from '../../lib/hashNav.ts';
import { TopologyPanel } from '../topology/TopologyPanel.tsx';
import { Button } from '../ui/Button.tsx';
import { useSteps } from './steps.ts';
import { useFieldMarks } from './useFieldMarks.ts';

interface StepLayoutProps {
  step: WizardStep;
  onNavigate: (step: WizardStep) => void;
  onFinish: () => void;
  children: ReactNode;
}

export function StepLayout({ step, onNavigate, onFinish, children }: StepLayoutProps) {
  const steps = useSteps();
  const index = Math.max(
    0,
    steps.findIndex((s) => s.id === step),
  );
  const meta = steps[index]!;
  const prev = steps[index - 1];
  const next = steps[index + 1];
  const t = useT();
  const root = useRef<HTMLDivElement>(null);
  useFieldMarks(root);
  const { sections, folded } = useSections();
  const allFolded = sections.length > 0 && sections.every((s) => folded.has(s.id));

  return (
    <div ref={root} className="flex flex-col gap-5">
      <header>
        <p className="font-mono text-xs text-accent-700 dark:text-accent-400">
          {t.common.stepOf(index + 1, steps.length)}
        </p>
        <h1 className="mt-1 text-2xl font-semibold tracking-tight">
          {t.common.steps[meta.id].title}
        </h1>
        <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
          {t.wizard.guide.intro[meta.id]}
        </p>
      </header>

      {step !== 'servers' && <TopologyPanel step={step} />}

      <div className="flex flex-col gap-3">
        {sections.length > 1 && (
          <Button
            className="self-end"
            icon={
              allFolded ? (
                <ChevronsUpDown className="h-4 w-4" aria-hidden />
              ) : (
                <ChevronsDownUp className="h-4 w-4" aria-hidden />
              )
            }
            onClick={() =>
              setFolded(
                sections.map((s) => s.id),
                !allFolded,
              )
            }
          >
            {allFolded ? t.common.sections.expandAll : t.common.sections.collapseAll}
          </Button>
        )}
        {children}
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
  );
}
