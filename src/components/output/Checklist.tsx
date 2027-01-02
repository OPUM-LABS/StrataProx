// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { useShown } from '../../store/asItRuns.ts';
import { RotateCcw } from 'lucide-react';
import { useMemo } from 'react';
import {
  localizedPhases,
  checklistProgress,
  generateChecklist,
  type ChecklistStep,
} from '../../engine/checklistGenerator.ts';
import { useNetworkPlan } from '../../engine/useNetworkPlan.ts';
import { useLocale, useT } from '../../i18n/index.ts';
import { useProject } from '../../store/projectStore.ts';
import { Button } from '../ui/Button.tsx';
import { EraseCommands } from './EraseCommands.tsx';
import { Commands } from '../ui/Commands.tsx';
import { StepText } from '../ui/StepText.tsx';

/** Interactive, ordered implementation checklist (PLAN.md §8). */
export function Checklist() {
  const locale = useLocale();
  const { config } = useShown();
  const state = useProject((s) => s.checklistState);
  const setStep = useProject((s) => s.setChecklistStep);
  const reset = useProject((s) => s.resetChecklist);
  const plan = useNetworkPlan();
  const steps = useMemo(() => generateChecklist(config, plan, locale), [config, plan, locale]);
  const progress = checklistProgress(steps, state);
  const t = useT();

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-center gap-4 border-t border-slate-200 py-4 dark:border-slate-800">
        <div className="min-w-48 flex-1">
          <div className="flex items-baseline justify-between text-sm">
            <span className="font-medium">{t.output.checklist.progress}</span>
            <span className="font-mono text-xs text-slate-600 dark:text-slate-400">
              {t.output.checklist.progressText(progress.done, progress.total, progress.percent)}
            </span>
          </div>
          <div
            className="mt-2 h-2 overflow-hidden bg-slate-200 dark:bg-slate-800"
            role="progressbar"
            aria-valuenow={progress.percent}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-label={t.output.checklist.progressLabel}
          >
            <div
              className="h-full bg-accent-500 transition-[width] duration-300"
              style={{ width: `${progress.percent}%` }}
            />
          </div>
        </div>
        <Button
          variant="ghost"
          icon={<RotateCcw className="h-4 w-4" />}
          disabled={progress.done === 0}
          onClick={() => window.confirm(t.output.checklist.confirmReset) && reset()}
          className="print:hidden"
        >
          {t.output.checklist.reset}
        </Button>
      </div>

      {localizedPhases(locale).map((phase, pi) => {
        const items = steps.filter((s) => s.phase === phase.id);
        if (items.length === 0) return null;
        const p = checklistProgress(items, state);
        return (
          <section
            key={phase.id}
            className="border-t border-slate-200 break-inside-avoid-page dark:border-slate-800"
          >
            <header className="flex items-center gap-3 border-b border-slate-200 px-5 py-3 dark:border-slate-800">
              <span className="font-mono text-xs text-accent-700 dark:text-accent-400">
                {String(pi + 1).padStart(2, '0')}
              </span>
              <h2 className="flex-1 text-sm font-semibold">{phase.title}</h2>
              <span
                className={`font-mono text-xs ${p.done === p.total ? 'text-emerald-600 dark:text-emerald-400' : 'text-slate-600 dark:text-slate-400'}`}
              >
                {p.done}/{p.total}
              </span>
            </header>
            <ol className="divide-y divide-slate-100 dark:divide-slate-800/70">
              {items.map((step) => (
                <StepItem
                  key={step.id}
                  step={step}
                  done={state[step.id] === true}
                  onToggle={(v) => setStep(step.id, v)}
                />
              ))}
            </ol>
          </section>
        );
      })}
    </div>
  );
}

function StepItem({
  step,
  done,
  onToggle,
}: {
  step: ChecklistStep;
  done: boolean;
  onToggle: (done: boolean) => void;
}) {
  const id = `step-${step.id}`;
  return (
    <li className="flex gap-3 px-5 py-3.5">
      <input
        id={id}
        type="checkbox"
        checked={done}
        onChange={(e) => onToggle(e.target.checked)}
        className="mt-0.5 h-4 w-4 shrink-0 cursor-pointer accent-accent-500"
      />
      <div className="min-w-0 flex-1">
        <label
          htmlFor={id}
          className={`cursor-pointer text-sm font-medium ${done ? 'text-slate-400 line-through dark:text-slate-400' : ''}`}
        >
          {step.title}
        </label>
        <StepText
          text={step.detail}
          className="mt-0.5 text-xs leading-relaxed text-slate-600 dark:text-slate-400"
        />
        {step.commands && <Commands text={step.commands} />}
        {step.erase && <EraseCommands text={step.erase} />}
      </div>
    </li>
  );
}
