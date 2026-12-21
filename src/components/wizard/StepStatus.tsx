import { ArrowDown, ArrowRight, Check } from 'lucide-react';
import { useT } from '../../i18n/index.ts';
import { goToField } from '../../lib/focusField.ts';
import type { WizardStep } from '../../lib/hashNav.ts';
import { useProject } from '../../store/projectStore.ts';
import { Button } from '../ui/Button.tsx';
import type { OpenItem } from './openItems.ts';
import { useSteps } from './steps.ts';
import { useOpenItems } from './useOpenItems.ts';

/** What this step still needs, one thing at a time, and where to go once it has it all. */
export function StepStatus({
  step,
  onNavigate,
  onFinish,
}: {
  step: WizardStep;
  onNavigate: (step: WizardStep) => void;
  onFinish: () => void;
}) {
  const t = useT();
  const s = t.wizard.guide.status;
  const mode = useProject((x) => x.config.meta.mode);
  const confirm = useProject((x) => x.confirmDesign);
  const steps = useSteps();
  const all = useOpenItems();
  const here = all.filter((i) => i.step === step);
  const first = here[0];
  const name = (id: WizardStep) => t.common.steps[id].title;

  if (first) {
    const { title, text } = describe(first, s);
    return (
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-md border-l-4 border-accent-500 bg-accent-500/10 px-4 py-3 print:hidden">
        <div className="min-w-0 flex-1 basis-72" role="status">
          <p className="text-xs text-slate-600 dark:text-slate-400">{s.open(here.length)}</p>
          <p className="text-sm font-semibold">{title}</p>
          {text && <p className="mt-0.5 text-sm">{text}</p>}
        </div>
        <div className="flex flex-wrap gap-2">
          {first.kind === 'confirm' && (
            <Button onClick={() => confirm(first.id)}>{s.confirm[first.id].right}</Button>
          )}
          <Button
            icon={<ArrowDown className="h-4 w-4" aria-hidden />}
            onClick={() =>
              first.kind === 'finding'
                ? goToField(first.finding.step, first.finding.field, mode)
                : goToField(first.step, first.field, mode)
            }
          >
            {t.service.deploy.guide.go}
          </Button>
        </div>
      </div>
    );
  }
  // The next step in order that still needs something, from here on and then from the start.
  const at = steps.findIndex((x) => x.id === step);
  const order = [...steps.slice(at + 1), ...steps.slice(0, at)];
  const next = order.find((x) => all.some((i) => i.step === x.id));
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 rounded-md border-l-4 border-emerald-600 bg-emerald-500/10 px-4 py-3 dark:border-emerald-500 print:hidden">
      <p className="flex min-w-0 flex-1 basis-72 items-center gap-2 text-sm" role="status">
        <Check aria-hidden className="h-5 w-5 shrink-0 text-emerald-600 dark:text-emerald-400" />
        {next ? s.clear : s.complete}
      </p>
      <Button
        icon={<ArrowRight className="h-4 w-4" aria-hidden />}
        onClick={() => (next ? onNavigate(next.id) : onFinish())}
      >
        {next
          ? s.goOn(name(next.id), all.filter((i) => i.step === next.id).length)
          : t.common.viewDeploymentPlan}
      </Button>
    </div>
  );
}

function describe(
  item: OpenItem,
  s: ReturnType<typeof useT>['wizard']['guide']['status'],
): { title: string; text?: string } {
  if (item.kind === 'finding') return { title: item.finding.title };
  return item.kind === 'missing' ? s.missing[item.id] : s.confirm[item.id];
}
