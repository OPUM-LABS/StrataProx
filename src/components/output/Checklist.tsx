import { Check, Copy, RotateCcw } from 'lucide-react';
import { useMemo, useState } from 'react';
import {
  PHASES,
  checklistProgress,
  generateChecklist,
  type ChecklistStep,
} from '../../engine/checklistGenerator.ts';
import { useNetworkPlan } from '../../engine/useNetworkPlan.ts';
import { copyText } from '../../lib/clipboard.ts';
import { useProject } from '../../store/projectStore.ts';
import { Button } from '../ui/Button.tsx';
import { InlineCode } from '../ui/InlineCode.tsx';

/** Interactive, ordered implementation checklist (PLAN.md §8). */
export function Checklist() {
  const config = useProject((s) => s.config);
  const state = useProject((s) => s.checklistState);
  const setStep = useProject((s) => s.setChecklistStep);
  const reset = useProject((s) => s.resetChecklist);
  const plan = useNetworkPlan();
  const steps = useMemo(() => generateChecklist(config, plan), [config, plan]);
  const progress = checklistProgress(steps, state);

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-center gap-4 rounded-xl border border-slate-200 bg-white px-5 py-4 dark:border-slate-800 dark:bg-slate-900/60">
        <div className="min-w-48 flex-1">
          <div className="flex items-baseline justify-between text-sm">
            <span className="font-medium">Deployment progress</span>
            <span className="font-mono text-xs text-slate-500 dark:text-slate-400">
              {progress.done} / {progress.total} steps · {progress.percent}%
            </span>
          </div>
          <div
            className="mt-2 h-2 overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800"
            role="progressbar"
            aria-valuenow={progress.percent}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-label="Checklist progress"
          >
            <div
              className="h-full rounded-full bg-accent-500 transition-[width] duration-300"
              style={{ width: `${progress.percent}%` }}
            />
          </div>
        </div>
        <Button
          variant="ghost"
          icon={<RotateCcw className="h-4 w-4" />}
          disabled={progress.done === 0}
          onClick={() => window.confirm('Untick all checklist steps?') && reset()}
          className="print:hidden"
        >
          Reset progress
        </Button>
      </div>

      {PHASES.map((phase, pi) => {
        const items = steps.filter((s) => s.phase === phase.id);
        if (items.length === 0) return null;
        const p = checklistProgress(items, state);
        return (
          <section
            key={phase.id}
            className="rounded-xl border border-slate-200 bg-white break-inside-avoid-page dark:border-slate-800 dark:bg-slate-900/60"
          >
            <header className="flex items-center gap-3 border-b border-slate-200 px-5 py-3 dark:border-slate-800">
              <span className="font-mono text-xs text-accent-500">
                {String(pi + 1).padStart(2, '0')}
              </span>
              <h2 className="flex-1 text-sm font-semibold">{phase.title}</h2>
              <span
                className={`font-mono text-xs ${p.done === p.total ? 'text-emerald-600 dark:text-emerald-400' : 'text-slate-500'}`}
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
        className="mt-0.5 h-4 w-4 shrink-0 cursor-pointer accent-orange-500"
      />
      <div className="min-w-0 flex-1">
        <label
          htmlFor={id}
          className={`cursor-pointer text-sm font-medium ${done ? 'text-slate-400 line-through dark:text-slate-500' : ''}`}
        >
          {step.title}
        </label>
        <p className="mt-0.5 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
          <InlineCode text={step.detail} />
        </p>
        {step.commands && <Commands text={step.commands} />}
      </div>
    </li>
  );
}

function Commands({ text }: { text: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <div className="group relative mt-2">
      <pre
        translate="no"
        className="overflow-x-auto rounded-md bg-slate-100 px-3 py-2 pr-16 font-mono text-[11px] leading-relaxed text-slate-800 dark:bg-slate-950 dark:text-slate-200 print:whitespace-pre-wrap"
      >
        {text.split('\n').map((line, i) => (
          <span key={i} className={`block ${/^\s*#/.test(line) ? 'text-slate-500' : ''}`}>
            {line || ' '}
          </span>
        ))}
      </pre>
      <button
        type="button"
        onClick={async () => {
          if (await copyText(text)) {
            setCopied(true);
            setTimeout(() => setCopied(false), 1500);
          }
        }}
        className="absolute top-1.5 right-1.5 inline-flex items-center gap-1 rounded bg-white/80 px-1.5 py-0.5 text-[11px] text-slate-600 opacity-70 hover:opacity-100 dark:bg-slate-800/80 dark:text-slate-300 print:hidden"
        aria-label="Copy commands"
      >
        {copied ? <Check className="h-3 w-3 text-emerald-500" /> : <Copy className="h-3 w-3" />}
        {copied ? 'Copied' : 'Copy'}
      </button>
    </div>
  );
}
