// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { ArrowRight, CircleCheck, Pencil } from 'lucide-react';
import { useState } from 'react';
import {
  ruleOfQuestion,
  openQuestions,
  askedQuestions,
  answerOf,
  questionOfRule,
  questionOptions,
  questionSetting,
  type Answer,
  type QuestionId,
} from '../../engine/confirm.ts';
import type { Evaluation } from '../../engine/rulesEngine.ts';
import { useExpert } from '../../lib/expert.ts';
import { useT } from '../../i18n/index.ts';
import { goToField } from '../../lib/focusField.ts';
import { useProject } from '../../store/projectStore.ts';
import { plannedAnswers } from '../docs/plannedAnswers.ts';
import { Button } from '../ui/Button.tsx';
import { FormSection } from '../ui/FormSection.tsx';
import { SEVERITY_STYLE } from './severity.ts';

interface Asked {
  ruleId: string;
  id: QuestionId;
}

const asked = (ruleId: string): Asked[] => {
  const id = questionOfRule(ruleId);
  return id ? [{ ruleId, id }] : [];
};

/** What no server tells, asked one after the other; each answer shows at once what it means. */
export function Questions({ evaluation }: { evaluation: Evaluation }) {
  const expert = useExpert();
  const t = useT();
  const q = t.health.questions;
  const p = t.health.page;
  const c = t.engine.confirm;
  const config = useProject((s) => s.config);
  const answer = useProject((s) => s.answerQuestion);
  /** By check, on this visit. */
  const [given, setGiven] = useState<readonly string[]>([]);
  const [skipped, setSkipped] = useState<readonly string[]>([]);
  const [chosen, setChosen] = useState<string | null>(null);

  const open = evaluation.unknown.flatMap((u) => asked(u.ruleId));
  // Also those of another day: whoever finds a wrong one has to be able to change it.
  const before = config.meta.running ? askedQuestions(config, () => true).filter((id) => !openQuestions(config).includes(id)).flatMap((id) => ruleOfQuestion(id) ?? []) : []; // prettier-ignore
  const answered = [...new Set([...before, ...given])].filter((r) => !open.some((o) => o.ruleId === r)).flatMap((r) => asked(r)); // prettier-ignore
  if (open.length + answered.length === 0) return null;
  const left = open.filter((o) => !skipped.includes(o.ruleId));
  const now = open.find((o) => o.ruleId === chosen) ?? left[0];
  const total = open.length + answered.length;
  const planned = plannedAnswers(config, t);

  const give = ({ ruleId, id }: Asked, value: Answer) => {
    answer(id, value);
    setGiven([...given.filter((r) => r !== ruleId), ruleId]);
    setChosen(null);
  };
  const skip = ({ ruleId }: Asked) => {
    setSkipped([...skipped, ruleId]);
    setChosen(null);
  };
  const setting = now && questionSetting(now.id);

  return (
    <FormSection
      id="health-unknown"
      title={open.length > 0 ? t.health.withCount(p.unknown, open.length) : p.unknown}
      description={p.unknownText(!expert)}
      startsFolded={open.length === 0 && given.length === 0}
    >
      <div aria-live="polite">
        {now ? (
          <div className="flex flex-col gap-3">
            <div>
              <p className="text-xs text-slate-600 dark:text-slate-400">
                {q.step(total - left.length + (left.includes(now) ? 1 : 0), total)}
              </p>
              <h3 className="mt-0.5 text-base font-semibold">{c.questions[now.id].question}</h3>
              {planned[now.id] && (
                <p className="text-sm text-slate-600 dark:text-slate-400">
                  {t.output.docs.questions.planned(planned[now.id]!)}
                </p>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {setting && q.elsewhere[now.id] && now.id === 'accounts' && <Elsewhere id={now.id} />}
              {questionOptions(now.id).map((o) => (
                <Button key={`${now.id}-${o}`} onClick={() => give(now, o)}>
                  {c.answers[o]}
                </Button>
              ))}
              {setting && q.elsewhere[now.id] && now.id !== 'accounts' && <Elsewhere id={now.id} />}
              <Button variant="ghost" onClick={() => skip(now)}>
                {q.skip}
              </Button>
            </div>
          </div>
        ) : open.length > 0 ? (
          <div className="flex flex-wrap items-center gap-3 text-sm">
            <p>{q.open(open.length, !expert)}</p>
            <Button onClick={() => setSkipped([])}>{q.askAgain}</Button>
          </div>
        ) : (
          <p className="flex items-center gap-2 text-sm text-emerald-700 dark:text-emerald-300">
            <CircleCheck className="h-4 w-4 shrink-0" aria-hidden />
            {q.done}
          </p>
        )}
      </div>
      {answered.length > 0 && (
        <div>
          <h3 className="text-sm font-semibold">{q.answered}</h3>
          <ul className="mt-1 divide-y divide-slate-200 dark:divide-slate-800">
            {answered.map((a) => {
              const f = evaluation.findings.find((x) => x.ruleId === a.ruleId);
              const style = f && SEVERITY_STYLE[f.severity];
              const Icon = style ? style.icon : CircleCheck;
              return (
                <li key={a.ruleId} className="flex items-start gap-2 py-1.5 text-sm">
                  <Icon
                    className={`mt-0.5 h-4 w-4 shrink-0 ${style ? style.text : 'text-emerald-600 dark:text-emerald-400'}`}
                    aria-hidden
                  />
                  <span className="min-w-0 flex-1">
                    {c.questions[a.id].label}: {c.answers[answerOf(config, a.id)]}
                    <span className="block text-xs text-slate-600 dark:text-slate-400">
                      {f ? `${t.common.labels.severity[f.severity]}: ${f.title}` : q.fine}
                    </span>
                  </span>
                  <Button
                    variant="ghost"
                    className="text-xs!"
                    icon={<Pencil className="h-3.5 w-3.5" aria-hidden />}
                    onClick={() => {
                      answer(a.id, 'unknown');
                      setGiven(given.filter((r) => r !== a.ruleId));
                      setSkipped(skipped.filter((r) => r !== a.ruleId));
                      setChosen(a.ruleId);
                    }}
                  >
                    {q.change}
                    <span className="sr-only">: {c.questions[a.id].label}</span>
                  </Button>
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </FormSection>
  );
}

/** An answer that is more than a choice: it is entered in the design. */
function Elsewhere({ id }: { id: QuestionId }) {
  const text = useT().health.questions.elsewhere[id];
  const setting = questionSetting(id)!;
  return (
    <Button
      icon={<ArrowRight className="h-4 w-4" aria-hidden />}
      onClick={() => goToField(setting.step, setting.field)}
    >
      {text}
    </Button>
  );
}
