import { useScrollCurrentIntoView } from '../../lib/useScrollCurrentIntoView.ts';
import { useEvaluation } from '../../engine/useEvaluation.ts';
import { useT } from '../../i18n/index.ts';
import type { WizardStep } from '../../lib/hashNav.ts';
import { SectionList } from './SectionList.tsx';
import { useSteps } from '../wizard/steps.ts';
import { useProject } from '../../store/projectStore.ts';
import { useOutcomes } from '../wizard/useOutcomes.ts';

interface StepRailProps {
  current: WizardStep | null;
  onSelect: (step: WizardStep) => void;
}

/** Vertical step list on large screens, horizontal scrollable stepper on small ones. */
export function StepRail({ current, onSelect }: StepRailProps) {
  const { byStep } = useEvaluation();
  const listRef = useScrollCurrentIntoView<HTMLOListElement>(current);
  const t = useT();
  const { rail } = useOutcomes();
  const steps = useSteps();
  const nodeCount = useProject((s) =>
    s.config.cluster.deployment === 'cluster' ? s.config.cluster.nodeCount : 1,
  );
  const read = useProject(
    (s) => Object.keys(s.servers).filter((k) => Number(k) <= nodeCount).length,
  );
  const summary = (id: WizardStep) =>
    id === 'servers' ? t.wizard.inventory.railRead(read, nodeCount) : rail[id];
  return (
    <nav aria-label={t.app.wizardSteps} className="print:hidden">
      <ol
        ref={listRef}
        className="flex gap-1 overflow-x-auto lg:max-h-[calc(100vh-var(--header-h,4rem)-2rem)] lg:flex-col"
      >
        {steps.map((step, i) => {
          const active = step.id === current;
          const Icon = step.icon;
          const issues = byStep[step.id];
          const badge =
            issues.critical > 0
              ? {
                  n: issues.critical,
                  cls: 'bg-red-500',
                  label: t.app.criticalCount(issues.critical),
                }
              : issues.warning > 0
                ? {
                    n: issues.warning,
                    cls: 'bg-amber-500',
                    label: t.app.warningCount(issues.warning),
                  }
                : null;
          return (
            <li key={step.id} className="shrink-0">
              <button
                type="button"
                onClick={() => onSelect(step.id)}
                aria-current={active ? 'step' : undefined}
                className={`flex w-full items-center gap-3 rounded-lg px-3 py-2 text-left transition-colors focus-visible:outline-2 focus-visible:outline-accent-500 ${
                  active
                    ? 'bg-slate-200/70 text-slate-900 dark:bg-slate-800 dark:text-white'
                    : 'text-slate-600 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-900'
                }`}
              >
                <span
                  className={`relative flex h-7 w-7 shrink-0 items-center justify-center rounded-md border font-mono text-xs ${
                    active
                      ? 'border-accent-500 text-accent-700 dark:text-accent-400'
                      : 'border-slate-300 dark:border-slate-700'
                  }`}
                >
                  {i + 1}
                  {badge && (
                    <span
                      className={`absolute -top-1.5 -right-1.5 min-w-4 rounded-sm px-1 text-center font-mono text-[10px] leading-4 font-semibold text-white ${badge.cls}`}
                      aria-label={badge.label}
                    >
                      {badge.n}
                    </span>
                  )}
                </span>

                <span className="min-w-0">
                  <span className="flex items-center gap-1.5 text-sm font-medium whitespace-nowrap">
                    <Icon className="h-3.5 w-3.5 opacity-70" aria-hidden />
                    {t.common.steps[step.id].title}
                  </span>
                  <span className="hidden text-xs text-slate-600 lg:block dark:text-slate-400">
                    {summary(step.id)}
                  </span>
                </span>
              </button>
              {active && <SectionList label={t.common.steps[step.id].title} />}
            </li>
          );
        })}
      </ol>
    </nav>
  );
}
