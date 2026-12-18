import { CalendarClock, ChevronRight, TerminalSquare } from 'lucide-react';
import type { ReactNode } from 'react';
import { isDone, type PlanEmbed, type PlanStep } from '../../engine/deploymentPlan.ts';
import type { SetupScript } from '../../engine/setupScript.ts';
import { useT } from '../../i18n/index.ts';
import { useProject } from '../../store/projectStore.ts';
import { CodeBlock } from '../ui/CodeBlock.tsx';
import { Commands } from '../ui/Commands.tsx';
import { InlineCode } from '../ui/InlineCode.tsx';
import { NetworkMatrix } from './NetworkMatrix.tsx';
import { QDeviceGuideView } from './QDeviceGuideView.tsx';

/** Commands longer than this fold to a header like a file. */
const MAX_INLINE_LINES = 12;

/** Ordered, tickable steps of one plan stage; each embeds the files it needs. */
export function PlanSteps({ steps }: { steps: PlanStep[] }) {
  const state = useProject((s) => s.checklistState);
  const setStep = useProject((s) => s.setChecklistStep);
  const t = useT();
  if (steps.length === 0)
    return (
      <p className="text-sm text-slate-600 dark:text-slate-400">{t.output.view.nothingToDo}</p>
    );
  return (
    <ol className="flex flex-col gap-3">
      {steps.map((step, i) => (
        <PlanStepItem
          key={step.key}
          n={i + 1}
          step={step}
          done={isDone(state, step.key)}
          onToggle={(v) => setStep(step.key, v)}
        />
      ))}
    </ol>
  );
}

function PlanStepItem({
  n,
  step,
  done,
  onToggle,
}: {
  n: number;
  step: PlanStep;
  done: boolean;
  onToggle: (done: boolean) => void;
}) {
  const t = useT();
  const id = `plan-${step.key}`;
  const commandLines = step.commands?.split('\n').length ?? 0;
  return (
    <li className="flex gap-3 rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900/60">
      <input
        id={id}
        type="checkbox"
        checked={done}
        onChange={(e) => onToggle(e.target.checked)}
        className="mt-0.5 h-5 w-5 shrink-0 cursor-pointer accent-accent-500"
      />
      <div className="flex min-w-0 flex-1 flex-col gap-2">
        <div>
          <label
            htmlFor={id}
            className={`cursor-pointer text-sm font-semibold ${done ? 'text-slate-500 line-through dark:text-slate-400' : ''}`}
          >
            <span className="mr-1.5 font-mono text-xs font-normal text-slate-500 dark:text-slate-400">
              {n}.
            </span>
            {step.title}
          </label>
          {step.every && (
            <span className="ml-2 inline-flex items-center gap-1 rounded bg-slate-500/10 px-1.5 py-0.5 align-middle font-mono text-[10px] font-medium text-slate-800 dark:text-slate-300">
              <CalendarClock className="h-3 w-3" aria-hidden />
              {t.output.view.every[step.every]}
            </span>
          )}
          {step.scripted && (
            <span
              title={t.output.view.script.badgeTitle}
              className="ml-2 inline-flex items-center gap-1 rounded bg-accent-500/10 px-1.5 py-0.5 align-middle font-mono text-[10px] font-medium text-accent-700 dark:text-accent-400"
            >
              <TerminalSquare className="h-3 w-3" aria-hidden />
              {t.output.view.script.badge}
            </span>
          )}
          <p className="mt-0.5 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
            <InlineCode text={step.detail} />
          </p>
        </div>
        {step.commands &&
          (step.listing || commandLines > MAX_INLINE_LINES ? (
            <CodeBlock
              foldable
              title={step.listing?.title ?? t.output.view.commands}
              code={step.commands}
              filename={step.listing?.download ?? `${step.id.replace('.', '-')}.sh`}
            />
          ) : (
            <Commands text={step.commands} />
          ))}
        {step.files.map((f) => (
          <CodeBlock key={f.name} foldable title={f.name} code={f.code} filename={f.download} />
        ))}
        {step.embed && <EmbedFold embed={step.embed} />}
      </div>
    </li>
  );
}

export function EmbedFold({ embed }: { embed: PlanEmbed }) {
  const t = useT();
  const body: Record<PlanEmbed, () => ReactNode> = {
    'network-matrix': () => <NetworkMatrix />,
    'qdevice-guide': () => <QDeviceGuideView />,
  };
  return (
    <details className="group/fold rounded-xl border border-slate-200 dark:border-slate-800 print:hidden">
      <summary className="flex cursor-pointer list-none items-center gap-2 bg-slate-50 px-4 py-2 text-xs font-medium focus-visible:outline-2 focus-visible:outline-accent-500 group-open/fold:border-b group-open/fold:border-slate-200 dark:bg-slate-900 dark:group-open/fold:border-slate-800">
        <ChevronRight
          className="h-3.5 w-3.5 transition-transform group-open/fold:rotate-90"
          aria-hidden
        />
        {t.output.view.embeds[embed]}
      </summary>
      <div className="p-4">{body[embed]()}</div>
    </details>
  );
}

/** The server's setup script: how to run it, and the script itself folded. */
export function ScriptCard({
  script,
  host,
  address,
  cluster = false,
}: {
  script: SetupScript;
  host: string;
  address: string | null;
  /** The cluster & storage script instead of a server's setup script. */
  cluster?: boolean;
}) {
  const t = useT();
  const s = t.output.view.script;
  const usage = [
    s.copy,
    `scp ${script.filename} root@${address ?? host}:`,
    s.dryRun,
    `bash ${script.filename}`,
    s.apply,
    `bash ${script.filename} --apply`,
  ].join('\n');
  return (
    <section className="flex flex-col gap-3 rounded-xl border border-accent-500/40 bg-accent-500/5 p-4">
      <div className="flex items-start gap-3">
        <TerminalSquare
          className="mt-0.5 h-5 w-5 shrink-0 text-accent-700 dark:text-accent-400"
          aria-hidden
        />
        <div>
          <h2 className="text-sm font-semibold">
            {cluster ? s.clusterTitle(host) : s.title(host)}
          </h2>
          <p className="mt-0.5 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
            <InlineCode text={cluster ? s.clusterText : s.text} />
          </p>
        </div>
      </div>
      <Commands text={usage} />
      <CodeBlock foldable title={script.filename} code={script.code} filename={script.filename} />
    </section>
  );
}
