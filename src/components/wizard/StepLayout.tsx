import { ArrowLeft, ArrowRight, FileText } from 'lucide-react';
import type { ReactNode } from 'react';
import type { WizardStep } from '../../lib/hashNav.ts';
import { TopologyPanel } from '../topology/TopologyPanel.tsx';
import { Button } from '../ui/Button.tsx';
import { STEP_META } from './steps.ts';

interface StepLayoutProps {
  step: WizardStep;
  onNavigate: (step: WizardStep) => void;
  onFinish: () => void;
  children: ReactNode;
}

export function StepLayout({ step, onNavigate, onFinish, children }: StepLayoutProps) {
  const index = STEP_META.findIndex((s) => s.id === step);
  const meta = STEP_META[index]!;
  const prev = STEP_META[index - 1];
  const next = STEP_META[index + 1];

  return (
    <div className="flex flex-col gap-4">
      <header>
        <p className="font-mono text-xs text-accent-700 dark:text-accent-400">
          Step {index + 1} of {STEP_META.length}
        </p>
        <h1 className="mt-1 text-2xl font-semibold tracking-tight">{meta.title}</h1>
      </header>

      <TopologyPanel step={step} />

      {children}

      <footer className="flex items-center justify-between gap-3 pt-2">
        {prev ? (
          <Button icon={<ArrowLeft className="h-4 w-4" />} onClick={() => onNavigate(prev.id)}>
            {prev.title}
          </Button>
        ) : (
          <span />
        )}
        {next ? (
          <Button variant="primary" onClick={() => onNavigate(next.id)}>
            {next.title}
            <ArrowRight className="h-4 w-4" />
          </Button>
        ) : (
          <Button variant="primary" icon={<FileText className="h-4 w-4" />} onClick={onFinish}>
            View deployment plan
          </Button>
        )}
      </footer>
    </div>
  );
}
