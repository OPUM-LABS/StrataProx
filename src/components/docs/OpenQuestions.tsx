import { ArrowRight, CircleCheck, CircleHelp } from 'lucide-react';
import {
  answerOf,
  askedQuestions,
  openQuestions,
  questionOptions,
  questionSetting,
  type Answer,
  type QuestionId,
} from '../../engine/confirm.ts';
import { useState } from 'react';
import { chapterOn } from '../../engine/report/build.ts';
import { useT } from '../../i18n/index.ts';
import { goToField } from '../../lib/focusField.ts';
import { useProject } from '../../store/projectStore.ts';
import { Button } from '../ui/Button.tsx';
import { FormSection } from '../ui/FormSection.tsx';
import { Segmented } from '../ui/Segmented.tsx';
import { useDocumentConfig } from './useReport.ts';

/**
 * What the chosen chapters say although no server tells it: answered here, it stands in the
 * document; without an answer the document says that it is not confirmed.
 */
export function OpenQuestions() {
  const config = useDocumentConfig();
  const answer = useProject((s) => s.answerQuestion);
  const t = useT();
  const d = t.output.docs.questions;
  const c = t.engine.confirm;
  const asked = askedQuestions(config, (id) => chapterOn(config.report, id, true));
  const r = t.engine.report;
  const { retention, schedule } = config.backup;
  /** What the design says, for the questions whether that fits. */
  const planned: Partial<Record<QuestionId, string>> = {
    restoreTest: r.backup.every[config.operations.restoreTestEvery],
    updates: r.security.every[config.operations.updateEvery],
    schedule,
    retention: [
      ...(retention.last ? [r.backup.last(retention.last)] : []),
      ...(['daily', 'weekly', 'monthly', 'yearly'] as const).flatMap((l) =>
        retention[l] ? [r.backup.levels[l](retention[l])] : [],
      ),
    ].join(', '),
  };
  const all = new Set(openQuestions(config));
  const left = asked.filter((id) => all.has(id)).length;
  // Not folded away by the last answer.
  const [doneBefore] = useState(left === 0);
  if (asked.length === 0) return null;
  return (
    <FormSection
      id="docs-confirm"
      title={left > 0 ? d.title(left) : d.done}
      description={d.intro}
      startsFolded={doneBefore}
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
                    onClick={() => goToField(setting.step, setting.field, config.meta.mode)}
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
