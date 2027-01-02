// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { untouched } from '../../lib/untouched.ts';
import { useExpert } from '../../lib/expert.ts';
import { CheckCircle2, ChevronRight, CircleHelp } from 'lucide-react';
import type { ReactNode } from 'react';
import {
  acceptedPenalty,
  PENALTY,
  scored,
  type Evaluation,
  type Finding,
} from '../../engine/rulesEngine.ts';
import { stepOfRule } from '../../engine/rules/stepOfRule.ts';
import { useEvaluation } from '../../engine/useEvaluation.ts';
import { useDateLocale, useT } from '../../i18n/index.ts';
import { goToField } from '../../lib/focusField.ts';
import { toHash } from '../../lib/hashNav.ts';
import { problemsOf } from '../../lib/operation.ts';
import { goToSection } from '../../lib/sections.ts';
import { byUrgency } from '../../lib/verdict.ts';
import { useProject } from '../../store/projectStore.ts';
import { useClusterState } from '../operation/useOperation.ts';
import { Banner } from '../ui/Banner.tsx';
import { FormSection } from '../ui/FormSection.tsx';
import { LineBox } from '../ui/Lines.tsx';
import { FindingLines } from './FindingLines.tsx';
import { FixedNote } from './FixedNote.tsx';
import { HealthCounts } from './HealthCounts.tsx';
import { healthParts } from './healthParts.ts';
import { ScoreRing } from './ScoreRing.tsx';
import { Questions } from './Questions.tsx';
import { useRisks } from './useRisks.tsx';

/**
 * Every finding of the health check: what matters most first, then the servers as they run and
 * the design, recommendations, accepted risks, what nobody knows, and what is fine.
 */
export function HealthView() {
  const expert = useExpert();
  const t = useT();
  const h = t.health;
  const p = h.page;
  const name = useProject((s) => s.config.meta.name);
  const change = useProject((s) => s.change?.name ?? null);
  const evaluation = useEvaluation();
  const { first, live, design, recommendations, accepted } = healthParts(evaluation);
  const { card, dialog } = useRisks();
  const dates = useDateLocale();
  const lines = (findings: Finding[], by?: 'consequence') => (
    <LineBox>
      <FindingLines findings={findings} {...(by && { by })} {...card} />
    </LineBox>
  );
  const readAt = live.find((f) => f.readAt)?.readAt;
  const cluster = useClusterState();
  const wrong = byUrgency(problemsOf(cluster));

  return (
    <div className="flex flex-col gap-5">
      <header>
        <p className="font-mono text-xs text-accent-700 dark:text-accent-400">{name}</p>
        <h1 className="mt-1 text-2xl font-semibold tracking-tight">{h.title}</h1>
        <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
          {change ? p.introChange(change) : p.intro}
        </p>
      </header>

      <FixedNote />
      {/* The score is about the design; what is broken right now comes first. */}
      {wrong.length > 0 && (
        <Banner tone="error" title={h.withCount(p.now, wrong.length)}>
          <p>
            {p.nowText}{' '}
            <a
              href={toHash({ view: 'operation' })}
              className="font-medium underline underline-offset-2"
            >
              {t.output.operation.today}
            </a>
          </p>
        </Banner>
      )}
      <Score evaluation={evaluation} />

      {first ? (
        <section
          id="health-first"
          aria-labelledby="health-first-title"
          className="flex scroll-mt-[calc(var(--header-h,4rem)+1rem)] flex-col gap-3 rounded-lg border border-accent-500 p-4"
        >
          <div>
            <h2 id="health-first-title" className="text-lg font-semibold">
              {p.first}
            </h2>
            <p className="mt-0.5 text-sm text-slate-600 dark:text-slate-400">{p.firstText}</p>
          </div>
          <LineBox>
            <FindingLines findings={[first]} startOpen dated {...card} />
          </LineBox>
        </section>
      ) : (
        <p className="flex items-center gap-2 rounded-lg bg-emerald-500/10 px-4 py-3 text-sm text-emerald-700 dark:text-emerald-300">
          <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden />
          {p.allClear}
        </p>
      )}

      <Questions evaluation={evaluation} />
      {live.length > 0 && (
        <FormSection
          id="health-live"
          title={p.live(live.length)}
          description={
            readAt
              ? p.liveText(new Date(readAt).toLocaleDateString(dates, { dateStyle: 'medium' }))
              : undefined
          }
        >
          {lines(live, 'consequence')}
        </FormSection>
      )}
      {design.length > 0 && (
        <FormSection id="health-design" title={p.design(design.length)}>
          {lines(design, 'consequence')}
        </FormSection>
      )}
      {accepted.length > 0 && (
        <FormSection
          id="health-accepted"
          title={h.withCount(p.accepted, accepted.length)}
          description={p.acceptedText}
        >
          {lines(accepted)}
        </FormSection>
      )}
      {recommendations.length > 0 && (
        <Fold
          id="health-recommendations"
          title={h.withCount(p.recommendations, recommendations.length)}
          text={p.recommendationsText(!expert)}
        >
          {lines(recommendations)}
        </Fold>
      )}
      {evaluation.hidden.length > 0 && (
        <Fold
          id="health-hidden"
          title={h.withCount(p.hidden, evaluation.hidden.length)}
          text={p.hiddenText}
        >
          <LineBox>
            <FindingLines findings={evaluation.hidden} hidden {...card} />
          </LineBox>
        </Fold>
      )}
      {evaluation.unchecked.length > 0 && (
        <Fold
          id="health-unchecked"
          title={h.withCount(p.unchecked, evaluation.unchecked.length)}
          text={p.uncheckedText}
        >
          <Unchecked list={evaluation.unchecked} />
        </Fold>
      )}
      <Fold
        id="health-passed"
        title={h.withCount(p.passed, evaluation.passed.length)}
        text={p.passedText}
      >
        <Passed evaluation={evaluation} />
      </Fold>
      {dialog}
    </div>
  );
}

/** The score and where it comes from. */
function Score({ evaluation }: { evaluation: Evaluation }) {
  const { score: s, questions: q } = useT().health;
  const { counts, findings, score, questions } = evaluation;
  const expert = useExpert();
  const fresh = useProject((p) => untouched(p.config));
  const { notYet } = s;
  const taken = findings.filter(
    (f) => f.status === 'accepted' && scored(f) && f.severity !== 'info',
  );
  const accepted = taken.reduce((sum, f) => sum + acceptedPenalty(f.severity), 0);
  const open = (severity: 'critical' | 'warning') =>
    findings.filter((f) => f.status === 'open' && f.severity === severity && scored(f)).length;
  const [critical, warning] = [open('critical'), open('warning')];
  const parts = [
    { n: critical, points: critical * PENALTY.critical, text: s.critical(critical, PENALTY.critical) }, // prettier-ignore
    { n: warning, points: warning * PENALTY.warning, text: s.warning(warning, PENALTY.warning) }, // prettier-ignore
    { n: taken.length, points: accepted, text: s.accepted(taken.length) },
    { n: questions.points > 0 ? questions.open : 0, points: questions.points, text: s.questions(questions.open) }, // prettier-ignore
  ].filter((p) => p.n > 0);
  const lost = parts.reduce((sum, p) => sum + p.points, 0);
  return (
    <section
      id="health-score"
      aria-label={s.caption}
      className="flex scroll-mt-[calc(var(--header-h,4rem)+1rem)] flex-wrap items-start gap-x-10 gap-y-4 rounded-lg border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900"
    >
      <div className="flex flex-col gap-3">
        {fresh ? (
          <p className="text-sm">{notYet}</p>
        ) : (
          !expert && <ScoreRing score={score} counts={counts} asked={questions.points} />
        )}
        <HealthCounts evaluation={evaluation} />
      </div>
      {!expert && (
        <div className="min-w-0 flex-1 basis-72 text-sm">
          <h2 className="font-semibold">{s.how}</h2>
          <dl className="mt-1.5 grid max-w-md grid-cols-[minmax(0,1fr)_auto] gap-x-4 gap-y-1">
            <dt>{s.start}</dt>
            <dd className="text-right tabular-nums">100</dd>
            {parts.map((p) => (
              <div key={p.text} className="contents">
                <dt>{p.text}</dt>
                <dd className="text-right tabular-nums">−{p.points}</dd>
              </div>
            ))}
            <dt className="border-t border-slate-200 pt-1 font-semibold dark:border-slate-800">
              {s.caption}
            </dt>
            <dd className="border-t border-slate-200 pt-1 text-right font-semibold tabular-nums dark:border-slate-800">
              {score}
            </dd>
          </dl>
          <ul className="mt-2 flex flex-col gap-0.5 text-xs text-slate-600 dark:text-slate-400">
            {lost > 100 && <li>{s.floor}</li>}
            {counts.critical + counts.warning > critical + warning && (
              <li>{s.noRead(counts.critical + counts.warning - critical - warning)}</li>
            )}
            {counts.info > 0 && <li>{s.noInfo}</li>}
            {questions.open > 0 && (
              <li>
                {s.noUnknown}{' '}
                <button
                  type="button"
                  onClick={() => goToSection('health-unknown')}
                  className="cursor-pointer font-medium text-accent-700 underline underline-offset-2 focus-visible:outline-2 focus-visible:outline-accent-500 dark:text-accent-400"
                >
                  {q.go}
                </button>
              </li>
            )}
          </ul>
        </div>
      )}
    </section>
  );
}

function Fold({
  id,
  title,
  text,
  children,
}: {
  id: string;
  title: string;
  text: string;
  children: ReactNode;
}) {
  return (
    <details
      id={id}
      className="group/fold scroll-mt-[calc(var(--header-h,4rem)+1rem)] bg-white dark:bg-slate-900 rounded-lg border border-slate-200 dark:border-slate-800"
    >
      <summary className="flex cursor-pointer list-none items-start gap-2 px-4 py-3 focus-visible:outline-2 focus-visible:outline-accent-500">
        <ChevronRight
          className="mt-0.5 h-4 w-4 shrink-0 transition-transform group-open/fold:rotate-90"
          aria-hidden
        />
        <span className="min-w-0">
          <span className="block text-sm font-semibold">{title}</span>
          <span className="block text-xs text-slate-600 dark:text-slate-400">{text}</span>
        </span>
      </summary>
      <div className="px-4 pb-4">{children}</div>
    </details>
  );
}

/** Checks that lack a value, each with the way to its field. */
function Unchecked({ list }: { list: Evaluation['unchecked'] }) {
  const { card } = useT().health;
  return (
    <ul className="grid gap-x-6 gap-y-2 text-sm sm:grid-cols-2">
      {list.map((c) => (
        <li key={c.ruleId} className="flex items-start gap-2">
          <CircleHelp
            className="mt-0.5 h-4 w-4 shrink-0 text-slate-500 dark:text-slate-400"
            aria-hidden
          />
          <span className="min-w-0">
            {c.title}{' '}
            <button
              type="button"
              onClick={() => goToField(c.step, c.field ?? '')}
              className="cursor-pointer font-medium text-accent-700 underline underline-offset-2 focus-visible:outline-2 focus-visible:outline-accent-500 dark:text-accent-400"
            >
              {card.goToSetting}
              <span className="sr-only">: {c.title}</span>
            </button>
          </span>
        </li>
      ))}
    </ul>
  );
}

/** What is fine, by the area it belongs to. */
function Passed({ evaluation }: { evaluation: Evaluation }) {
  const steps = useT().common.steps;
  const areas = new Map<ReturnType<typeof stepOfRule>, Evaluation['passed']>();
  for (const c of evaluation.passed) {
    const step = stepOfRule(c.id);
    areas.set(step, [...(areas.get(step) ?? []), c]);
  }
  return (
    <div className="grid gap-x-6 gap-y-4 sm:grid-cols-2 xl:grid-cols-3">
      {[...areas].map(([step, list]) => (
        <section key={step}>
          <h3 className="text-sm font-semibold">
            {steps[step].title}{' '}
            <span className="font-normal text-slate-600 dark:text-slate-400">{list.length}</span>
          </h3>
          <ul className="mt-1 flex flex-col gap-1 text-xs text-slate-600 dark:text-slate-400">
            {list.map((c) => (
              <li key={c.id} className="flex items-start gap-1.5">
                <CheckCircle2
                  className="mt-0.5 h-3 w-3 shrink-0 text-emerald-600 dark:text-emerald-500"
                  aria-hidden
                />
                {c.label}
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}
