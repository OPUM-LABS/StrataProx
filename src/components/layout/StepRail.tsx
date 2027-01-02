// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { isOpenWarning } from '../../engine/designCheck.ts';
import { Check, ClipboardCheck, Plug, type LucideIcon } from 'lucide-react';
import { useMemo, type ReactNode } from 'react';
import { useEvaluation } from '../../engine/useEvaluation.ts';
import { useExpert } from '../../lib/expert.ts';
import { untouched } from '../../lib/untouched.ts';
import { HealthRail } from '../health/HealthRail.tsx';
import { goesOn, useScrollCurrentIntoView } from '../../lib/useScrollCurrentIntoView.ts';
import { useT } from '../../i18n/index.ts';
import { toHash, type Route, type WizardStep } from '../../lib/hashNav.ts';
import { DesignUndo } from './DesignUndo.tsx';
import { SectionList } from './SectionList.tsx';
import { readsServers } from '../../lib/serverState.ts';
import { STEP_META } from '../wizard/steps.ts';
import { useProject } from '../../store/projectStore.ts';
import { openQuestions, questionSetting } from '../../engine/confirm.ts';
import { stepOfField } from '../../lib/designSteps.ts';
import { isAbout } from '../../lib/fieldMarks.ts';
import { useOpenItems } from '../wizard/useOpenItems.ts';
import { useOutcomes } from '../wizard/useOutcomes.ts';

interface StepRailProps {
  current: WizardStep | null;
  /** The page that is open, of those beside the steps. */
  page?: Route['view'];
  /** Shows the connections here, as there is no operation yet. */
  connections?: boolean;
  onSelect: (step: WizardStep) => void;
}

/** Vertical step list on large screens, horizontal scrollable stepper on small ones. */
export function StepRail({ current, page, connections = false, onSelect }: StepRailProps) {
  const open = useOpenItems().filter((i) => !(i.kind === 'confirm' && i.later));
  const { findings } = useEvaluation();
  const listRef = useScrollCurrentIntoView<HTMLOListElement>(current ?? page);
  const t = useT();
  const { rail } = useOutcomes();
  const config = useProject((s) => s.config);
  /** Steps with something nobody confirmed: no tick for what is only assumed. */
  const assumed = useMemo(
    () =>
      new Set(
        openQuestions(config).flatMap((id) => {
          const at = questionSetting(id);
          return at ? [stepOfField(at.step, at.field)] : [];
        }),
      ),
    [config],
  );
  const nodeCount = useProject((s) =>
    s.config.cluster.deployment === 'cluster' ? s.config.cluster.nodeCount : 1,
  );
  const read = useProject(
    (s) => Object.keys(s.servers).filter((k) => Number(k) <= nodeCount).length,
  );
  const asked = useProject((s) => readsServers(s.config, read));
  const summary = (id: WizardStep) =>
    id === 'servers' && asked
      ? `${rail[id]} · ${t.wizard.inventory.railRead(read, nodeCount)}`
      : rail[id];
  return (
    <nav
      aria-label={t.app.wizardSteps}
      className="lg:flex lg:max-h-[calc(100vh-var(--header-h,4rem)-1.5rem)] lg:flex-col print:hidden"
    >
      {(current || page === 'health') && <DesignUndo current={current ?? 'health'} />}
      <ol
        ref={listRef}
        // On a phone all of them are in sight: what is beside the screen, nobody looks for.
        className={`flex gap-1 overflow-x-auto max-sm:flex-wrap max-sm:overflow-visible lg:min-h-0 lg:flex-col ${goesOn}`}
      >
        {STEP_META.map((step, i) => {
          const active = step.id === current;
          const Icon = step.icon;
          const items = open.filter((x) => x.step === step.id || (x.kind === 'finding' && isAbout(x.finding, step.id))); // prettier-ignore
          // What the servers report counts too: a tick beside a broken disk would be wrong.
          const reported = findings.filter((f) => f.live && f.step === step.id && isOpenWarning(f)); // prettier-ignore
          const n = items.length + reported.length;
          const unsure = n === 0 && assumed.has(step.id);
          const badge =
            n === 0
              ? null
              : {
                  n,
                  cls:
                    items.some((x) => x.kind === 'finding' && x.severity === 'critical') ||
                    reported.some((f) => f.severity === 'critical')
                      ? 'bg-red-600 text-white'
                      : 'bg-amber-500 text-slate-950',
                  label: t.app.openCount(n),
                };
          return (
            <li key={step.id} className="shrink-0">
              <button
                type="button"
                onClick={() => onSelect(step.id)}
                aria-current={active ? 'step' : undefined}
                className={`flex w-full items-center gap-3 rounded-lg px-3 py-2 text-left max-sm:gap-1.5 max-sm:px-1.5 max-sm:py-1.5 transition-colors focus-visible:outline-2 focus-visible:outline-accent-500 ${
                  active
                    ? 'bg-slate-200/70 text-slate-900 dark:bg-slate-800 dark:text-white'
                    : 'text-slate-600 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-900'
                }`}
              >
                <span
                  className={`relative flex h-7 w-7 shrink-0 items-center justify-center rounded-md border font-mono text-xs ${
                    // In order is quiet: the steps with something open stand out.
                    !badge && !unsure
                      ? 'border-slate-300 text-emerald-600 dark:border-slate-700 dark:text-emerald-400'
                      : active
                        ? 'border-accent-500 text-accent-700 dark:text-accent-400'
                        : 'border-slate-300 dark:border-slate-700'
                  }`}
                >
                  {badge ? (
                    i + 1
                  ) : unsure ? (
                    <span role="img" title={t.app.stepAssumed} aria-label={t.app.stepAssumed}>
                      ?
                    </span>
                  ) : (
                    <Check className="h-4 w-4" aria-label={t.app.stepClear} />
                  )}
                  {badge && (
                    <span
                      className={`absolute -top-1.5 -right-1.5 min-w-4 rounded-sm px-1 text-center font-mono text-[11px] leading-4 font-semibold ${badge.cls}`}
                      aria-label={badge.label}
                    >
                      {badge.n}
                    </span>
                  )}
                </span>

                <span className="min-w-0">
                  <span className="flex items-center gap-1.5 text-sm font-medium whitespace-nowrap">
                    <Icon className="h-3.5 w-3.5 shrink-0 opacity-70 max-sm:hidden" aria-hidden />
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
        <DesignCheck active={page === 'health'} />
        {connections && <Connections active={page === 'connections'} />}
      </ol>
    </nav>
  );
}

/** Beside the steps: a page that is about all of them, with a line about it. */
function Beside({
  route,
  title,
  icon: Icon,
  active,
  line,
  children,
}: {
  route: Route;
  title: string;
  icon: LucideIcon;
  active: boolean;
  line?: string;
  /** Under it while it is open: its parts. */
  children: ReactNode;
}) {
  return (
    <>
      <a
        href={toHash(route)}
        aria-current={active ? 'page' : undefined}
        className={`flex w-full items-center gap-3 rounded-lg px-3 py-2 transition-colors max-sm:gap-1.5 max-sm:px-1.5 max-sm:py-1.5 focus-visible:outline-2 focus-visible:outline-accent-500 ${
          active
            ? 'bg-slate-200/70 text-slate-900 dark:bg-slate-800 dark:text-white'
            : 'text-slate-600 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-900'
        }`}
      >
        <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md border border-slate-300 dark:border-slate-700">
          <Icon className="h-3.5 w-3.5" aria-hidden />
        </span>
        <span className="min-w-0">
          <span className="block text-sm font-medium whitespace-nowrap">{title}</span>
          {line && (
            <span className="hidden text-xs text-slate-600 lg:block dark:text-slate-400">
              {line}
            </span>
          )}
        </span>
      </a>
      {active && children}
    </>
  );
}

/** What the checks say about the whole design, after its steps; open, its parts are under it. */
function DesignCheck({ active }: { active: boolean }) {
  const t = useT().health;
  const { score, counts } = useEvaluation();
  const expert = useExpert();
  const found = [
    counts.critical > 0 ? t.counts.critical(counts.critical) : '',
    counts.warning > 0 ? t.counts.warning(counts.warning) : '',
  ].filter(Boolean);
  const line = expert ? found.join(', ') : `${t.score.caption} ${score}`;
  const fresh = useProject((s) => untouched(s.config));
  return (
    <li className="shrink-0 lg:mt-2 lg:border-t lg:border-slate-200 lg:pt-2 lg:dark:border-slate-800">
      <Beside
        {...{ route: { view: 'health' }, title: t.title, icon: ClipboardCheck, active }}
        {...(fresh || !line ? {} : { line })}
      >
        <div className="mt-1 hidden lg:ml-6.5 lg:block lg:border-l lg:border-slate-300 lg:dark:border-slate-700">
          <HealthRail />
        </div>
      </Beside>
    </li>
  );
}

function Connections({ active }: { active: boolean }) {
  const { connections } = useT().service.reads;
  return (
    <li className="shrink-0">
      <Beside {...{ route: { view: 'connections' }, title: connections, icon: Plug, active }}>
        <SectionList label={connections} />
      </Beside>
    </li>
  );
}
