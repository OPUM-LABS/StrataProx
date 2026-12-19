import { CalendarClock, ChevronRight, TerminalSquare } from 'lucide-react';
import type { ReactNode } from 'react';
import { isDone, type PlanEmbed, type PlanStep } from '../../engine/deploymentPlan.ts';
import type { SetupScript } from '../../engine/setupScript.ts';
import { useT } from '../../i18n/index.ts';
import { keepInView, setFolded } from '../../lib/sections.ts';
import { useProject } from '../../store/projectStore.ts';
import { CodeBlock } from '../ui/CodeBlock.tsx';
import { Commands } from '../ui/Commands.tsx';
import { FormSection } from '../ui/FormSection.tsx';
import { InlineCode } from '../ui/InlineCode.tsx';
import { NetworkMatrix } from './NetworkMatrix.tsx';
import { QDeviceGuideView } from './QDeviceGuideView.tsx';

/** Commands longer than this fold to a header like a file. */
const MAX_INLINE_LINES = 12;

/** Ordered, tickable steps of one plan stage, each in a frame with the files it needs. */
export function PlanSteps({ steps, level = 2 }: { steps: PlanStep[]; level?: 2 | 3 }) {
  const state = useProject((s) => s.checklistState);
  const setStep = useProject((s) => s.setChecklistStep);
  const t = useT();
  if (steps.length === 0)
    return (
      <p className="text-sm text-slate-600 dark:text-slate-400">{t.output.view.nothingToDo}</p>
    );
  return (
    <ol className="flex flex-col gap-4">
      {steps.map((step, i) => (
        <PlanStepItem
          key={step.key}
          n={i + 1}
          step={step}
          level={level}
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
  level,
  done,
  onToggle,
}: {
  n: number;
  step: PlanStep;
  level: 2 | 3;
  done: boolean;
  onToggle: (done: boolean) => void;
}) {
  const t = useT();
  const id = `plan-${step.key}`;
  const commandLines = step.commands?.split('\n').length ?? 0;
  return (
    <li>
      <FormSection
        id={id}
        title={`${n}. ${step.title}`}
        level={level}
        done={done}
        description={<InlineCode text={step.detail} />}
        lead={
          <input
            type="checkbox"
            checked={done}
            aria-label={t.output.view.doneLabel(step.title)}
            onChange={(e) => {
              const { checked } = e.target;
              keepInView(e.target.closest<HTMLElement>('[data-section]')!, () => {
                // Ticked, the step folds; unticked, it opens.
                setFolded([id], null);
                onToggle(checked);
              });
            }}
            className="h-5 w-5 shrink-0 cursor-pointer accent-accent-500"
          />
        }
        aside={
          (step.every || step.scripted) && (
            <>
              {step.every && (
                <span className="inline-flex items-center gap-1 rounded bg-slate-500/10 px-1.5 py-0.5 font-mono text-[10px] font-medium text-slate-800 dark:text-slate-300">
                  <CalendarClock className="h-3 w-3" aria-hidden />
                  {t.output.view.every[step.every]}
                </span>
              )}
              {step.scripted && (
                <span
                  title={t.output.view.script.badgeTitle}
                  className="inline-flex items-center gap-1 rounded bg-accent-500/10 px-1.5 py-0.5 font-mono text-[10px] font-medium text-accent-700 dark:text-accent-400"
                >
                  <TerminalSquare className="h-3 w-3" aria-hidden />
                  {t.output.view.script.badge}
                </span>
              )}
            </>
          )
        }
      >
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
      </FormSection>
    </li>
  );
}

const EMBED: Record<PlanEmbed, () => ReactNode> = {
  'network-matrix': () => <NetworkMatrix />,
  'qdevice-guide': () => <QDeviceGuideView />,
};

function EmbedFold({ embed }: { embed: PlanEmbed }) {
  const t = useT();
  return (
    <details className="group/fold rounded-xl border border-slate-200 dark:border-slate-800 print:hidden">
      <summary className="flex cursor-pointer list-none items-center gap-2 bg-slate-50 px-4 py-2 text-xs font-medium focus-visible:outline-2 focus-visible:outline-accent-500 group-open/fold:border-b group-open/fold:border-slate-200 dark:bg-slate-900 dark:group-open/fold:border-slate-800">
        <ChevronRight
          className="h-3.5 w-3.5 transition-transform group-open/fold:rotate-90"
          aria-hidden
        />
        {t.output.view.embeds[embed]}
      </summary>
      <div className="p-4">{EMBED[embed]()}</div>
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
    <FormSection
      id={cluster ? 'plan-cluster-script' : `plan-script-${host}`}
      title={cluster ? s.clusterTitle(host) : s.title(host)}
      description={<InlineCode text={cluster ? s.clusterText : s.text} />}
      lead={<TerminalSquare className="h-5 w-5 text-accent-700 dark:text-accent-400" aria-hidden />}
    >
      <Commands text={usage} />
      <CodeBlock foldable title={script.filename} code={script.code} filename={script.filename} />
    </FormSection>
  );
}

/** The QDevice guide in the overview, when the cluster would gain from one. */
export function QDeviceSuggestion() {
  const t = useT();
  return (
    <FormSection id="plan-qdevice-guide" title={t.output.view.embeds['qdevice-guide']} startsFolded>
      <QDeviceGuideView />
    </FormSection>
  );
}
