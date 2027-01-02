// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { useMemo } from 'react';
import { ArrowRight, CircleCheck, CircleHelp } from 'lucide-react';
import {
  answerOf,
  askedQuestions,
  openQuestions,
  questionOptions,
  questionSetting,
  withSeenAnswers,
  type Answer,
} from '../../engine/confirm.ts';
import { chapterOn } from '../../engine/report/build.ts';
import { useT } from '../../i18n/index.ts';
import { goToField } from '../../lib/focusField.ts';
import { useProject } from '../../store/projectStore.ts';
import { Button } from '../ui/Button.tsx';
import { FormSection } from '../ui/FormSection.tsx';
import { Segmented } from '../ui/Segmented.tsx';
import { plannedAnswers } from './plannedAnswers.ts';
import { useDocumentConfig } from './useReport.ts';

/**
 * What the chosen chapters say although no server tells it: answered here, it stands in the
 * document; without an answer the document says that it is not confirmed.
 */
export function OpenQuestions() {
  const asked0 = useDocumentConfig();
  const servers = useProject((s) => s.servers);
  const tests = useProject((s) => s.restoreTests);
  // The document takes what the servers said for an answer: here it is none to be asked any more.
  const config = useMemo(() => withSeenAnswers(asked0, servers, tests), [asked0, servers, tests]);
  const answer = useProject((s) => s.answerQuestion);
  const t = useT();
  const d = t.output.docs.questions;
  const c = t.engine.confirm;
  const asked = askedQuestions(config, (id) => chapterOn(config.report, id, true));
  const planned = plannedAnswers(config, t);
  const all = new Set(openQuestions(config));
  const before = new Set(openQuestions(asked0));
  const left = asked.filter((id) => all.has(id)).length;
  if (asked.length === 0) return null;
  return (
    <FormSection
      id="docs-confirm"
      title={left > 0 ? d.title(left) : d.done}
      description={d.intro}
      startsFolded
    >
      <ul className="divide-y divide-slate-200 dark:divide-slate-800">
        {asked.map((id) => {
          const value = answerOf(config, id);
          const setting = questionSetting(id);
          const Icon = value === 'unknown' ? CircleHelp : CircleCheck;
          const options: readonly Answer[] = ['unknown', ...questionOptions(id)];
          // An answer that is entered in the design, such as the names of the administrators.
          const entered = !options.includes(value);
          return (
            <li key={id} className="flex flex-col gap-2 py-3 first:pt-0 last:pb-0">
              <p className="flex items-start gap-2 text-sm">
                <Icon
                  className={`mt-0.5 h-4 w-4 shrink-0 ${value === 'unknown' ? 'text-slate-500 dark:text-slate-400' : 'text-emerald-600 dark:text-emerald-400'}`}
                  aria-hidden
                />
                <span>
                  {c.questions[id].question}
                  {before.has(id) && !all.has(id) && (
                    <span className="block text-xs text-slate-600 dark:text-slate-400">
                      {d.seen}
                    </span>
                  )}
                  {planned[id] && (
                    <span className="block text-xs text-slate-600 dark:text-slate-400">
                      {d.planned(planned[id])}
                    </span>
                  )}
                </span>
              </p>
              <div className="flex flex-wrap items-center gap-2 pl-6">
                {entered ? (
                  <span className="text-sm">{c.answers[value]}</span>
                ) : (
                  <Segmented
                    label={c.questions[id].label}
                    hideLabel
                    value={value}
                    options={options.map((o) => ({ value: o, label: c.answers[o] }))}
                    onChange={(next) => answer(id, next)}
                  />
                )}
                {setting && (
                  <Button
                    variant="ghost"
                    icon={<ArrowRight className="h-3.5 w-3.5" aria-hidden />}
                    className="text-xs!"
                    aria-label={`${d.setting}: ${c.questions[id].label}`}
                    onClick={() => goToField(setting.step, setting.field)}
                  >
                    {d.setting}
                  </Button>
                )}
              </div>
            </li>
          );
        })}
      </ul>
    </FormSection>
  );
}
