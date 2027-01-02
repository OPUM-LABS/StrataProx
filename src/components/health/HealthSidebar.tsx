// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { isOpenWarning } from '../../engine/designCheck.ts';
import { untouched } from '../../lib/untouched.ts';
import { ArrowRight, CheckCircle2 } from 'lucide-react';
import type { Finding } from '../../engine/rulesEngine.ts';
import { useEvaluation } from '../../engine/useEvaluation.ts';
import { useT } from '../../i18n/index.ts';
import { toHash, type Route, type WizardStep } from '../../lib/hashNav.ts';
import { PortList } from './PortList.tsx';
import { FindingLines } from './FindingLines.tsx';
import { LineBox } from '../ui/Lines.tsx';
import { useExpert } from '../../lib/expert.ts';
import { useProject } from '../../store/projectStore.ts';
import { isAbout } from '../../lib/fieldMarks.ts';
import { goToOpenItem } from '../wizard/goToOpenItem.ts';
import { openItemText } from '../../engine/openItems.ts';
import { useOpenItems } from '../wizard/useOpenItems.ts';
import { FixedNote } from './FixedNote.tsx';
import { HealthCounts } from './HealthCounts.tsx';
import { ScoreRing } from './ScoreRing.tsx';
import { scoreVerdict, settled, SEVERITY_STYLE } from './severity.ts';
import { useRisks } from './useRisks.tsx';

const open = (findings: readonly Finding[]) => findings.filter((f) => isOpenWarning(f));
/** What the VMs and containers can do something about. */
const ofGuests = (f: Finding) =>
  f.live === 'guests' || /^(compute|windows)\.|^live\.ram$/.test(f.ruleId);

/** The health check beside the design: the score, what concerns this step, and the way to all. */
export function HealthSidebar({ step }: { step: WizardStep }) {
  const t = useT().health;
  const s = t.sidebar;
  const evaluation = useEvaluation();
  const { findings, counts, score } = evaluation;
  const { card, dialog } = useRisks();
  const here = open(findings).filter((f) => isAbout(f, step));
  const questions = useOpenItems().filter((i) => i.step === step && i.kind !== 'finding');
  const advice = findings.filter((f) => f.status === 'open' && f.severity === 'info' && isAbout(f, step)); // prettier-ignore
  const all = useT();
  const fresh = useProject((s) => untouched(s.config));
  const { notYet } = t.score;
  /** It is about the target; what runs is judged under Operation. */
  const changing = useProject((s) => s.change !== undefined && !s.change.repair);
  const expert = useExpert();
  const problems = counts.critical + counts.warning;
  return (
    <aside
      aria-label={t.title}
      className="rounded-lg border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900 print:hidden"
    >
      <h2 className="border-b border-slate-200 px-4 py-3 text-sm font-semibold dark:border-slate-800">
        {changing ? t.withChange : t.title}
      </h2>
      <div className="flex max-h-[calc(100vh-9rem)] flex-col gap-4 overflow-y-auto px-4 py-4">
        <div className="flex flex-col gap-3">
          {fresh ? (
            <p className="text-sm">{notYet}</p>
          ) : expert ? null : (
            <ScoreRing score={score} counts={counts} asked={evaluation.questions.points} />
          )}
          {/* Without a word the numbers would be read as those of this page. */}
          {problems > 0 && !fresh && (
            <p className="text-[13px]">{s.whole(problems, here.length)}</p>
          )}
          <HealthCounts evaluation={evaluation} />
          <AllFindings />
        </div>
        <FixedNote />
        {problems === 0 ? (
          <Fine text={s.allClear} />
        ) : (
          <section className="flex flex-col gap-2">
            <h3 className="text-sm font-semibold">{t.withCount(s.concerns.step, here.length)}</h3>
            {here.length === 0 && questions.length > 0 ? null : here.length === 0 ? (
              <Fine text={s.clear.step} />
            ) : (
              <LineBox>
                <FindingLines findings={here} dated {...card} />
              </LineBox>
            )}
            {/* Questions are no findings, but the number above the page counts both. */}
            {questions.length > 0 && (
              <div className="text-sm">
                <p>{s.toSay(questions.length)}</p>
                <ul className="mt-1 flex flex-col items-start gap-1">
                  {questions.map((i) => (
                    <li key={i.kind === 'finding' ? '' : i.id}>
                      <button
                        type="button"
                        onClick={() => goToOpenItem(i)}
                        className="cursor-pointer text-left font-medium text-accent-700 underline underline-offset-2 focus-visible:outline-2 focus-visible:outline-accent-500 dark:text-accent-400"
                      >
                        {openItemText(i, all).title}
                      </button>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </section>
        )}
        {step === 'network' && <PortList />}
        {advice.length > 0 && (
          <details className="text-sm">
            <summary className="cursor-pointer font-medium">{s.advice(advice.length)}</summary>
            <div className="mt-2">
              <LineBox>
                <FindingLines findings={advice} dated {...card} />
              </LineBox>
            </div>
          </details>
        )}
      </div>
      {dialog}
    </aside>
  );
}

const Fine = ({ text }: { text: string }) => (
  <p className="flex items-center gap-2 text-sm text-emerald-700 dark:text-emerald-300">
    <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden />
    {text}
  </p>
);

function AllFindings() {
  return (
    <a
      href={toHash({ view: 'health' })}
      className="inline-flex w-fit items-center gap-1 text-sm font-medium text-accent-700 underline underline-offset-2 dark:text-accent-400"
    >
      {useT().health.all}
      <ArrowRight className="h-3.5 w-3.5" aria-hidden />
    </a>
  );
}

/** The same in one line: where a column has no room, and on the pages beside the design. */
export function HealthLine({ route }: { route: Route }) {
  const t = useT().health;
  const evaluation = useEvaluation();
  const { counts, score, findings } = evaluation;
  const { text: byScore, verdict } = scoreVerdict(score, counts.critical > 0, settled(counts), evaluation.questions.points); // prettier-ignore
  const { card, dialog } = useRisks();
  const fresh = useProject((s) => untouched(s.config));
  const expert = useExpert();
  const changing = useProject((s) => s.change !== undefined && !s.change.repair);
  if (fresh) return null;
  const said = [
    counts.critical > 0 ? t.counts.critical(counts.critical) : '',
    counts.warning > 0 ? t.counts.warning(counts.warning) : '',
  ].filter(Boolean);
  // What is counted here has the colour of the worst of it: many warnings are still no red.
  const text =
    !expert && said.length === 0
      ? byScore
      : counts.critical > 0
        ? SEVERITY_STYLE.critical.text
        : counts.warning > 0
          ? SEVERITY_STYLE.warning.text
          : 'text-emerald-700 dark:text-emerald-400';
  const here = route.view === 'guests' ? open(findings).filter(ofGuests) : [];
  // Whoever works on a guest wants what concerns guests; the rest stands in the left column.
  if (expert && route.view === 'guests' && here.length === 0) return <FixedNote />;
  return (
    <div
      className={`flex flex-col gap-2 bg-white dark:bg-slate-900 rounded-lg border border-slate-200 px-4 py-2 text-sm dark:border-slate-800 print:hidden ${route.view === 'wizard' ? 'lg:hidden' : ''}`}
    >
      <p className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <span className="font-semibold">{changing ? t.withChange : t.title}</span>
        {!expert && <span className="font-semibold tabular-nums">{t.score.of(score)}</span>}
        <span className={text}>
          {said.length > 0 ? said.join(', ') : expert ? t.page.allClear : t.score.verdict[verdict]}
        </span>
        <AllFindings />
      </p>
      {here.length > 0 && (
        <details>
          <summary className="cursor-pointer font-medium">
            {t.withCount(t.sidebar.concerns.guests, here.length)}
          </summary>
          <div className="mt-2">
            <LineBox>
              <FindingLines findings={here} by="consequence" dated {...card} />
            </LineBox>
          </div>
        </details>
      )}
      <FixedNote />
      {dialog}
    </div>
  );
}
