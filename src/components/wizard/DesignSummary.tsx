// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { ArrowRight } from 'lucide-react';
import { useT } from '../../i18n/index.ts';
import { goToElement } from '../../lib/focusField.ts';
import { toHash } from '../../lib/hashNav.ts';
import { FormSection } from '../ui/FormSection.tsx';
import { SectionInfoContext, type SectionInfo } from '../ui/sectionInfo.ts';
import { StepCircle } from '../ui/StepGuide.tsx';
import { summaryOf } from './sectionInfos.ts';
import { STEP_META } from './steps.ts';
import { useOpenItems } from './useOpenItems.ts';
import { useProject } from '../../store/projectStore.ts';

/** The whole design on one card, after its last step: what was chosen and what is still open. */
export function DesignSummary({ infos }: { infos: Record<string, SectionInfo> }) {
  const t = useT();
  const s = t.wizard.guide.overview;
  const steps = STEP_META;
  const open = useOpenItems();
  const config = useProject((x) => x.config);
  const lines = summaryOf(config, infos, t);
  const text = open.length === 0 ? s.complete : s.open(open.length);
  return (
    <SectionInfoContext value={{ 'design-summary': { text, isDefault: false, folded: true } }}>
      <FormSection id="design-summary" title={s.title} description={text}>
        <ol className="flex flex-col divide-y divide-slate-200 dark:divide-slate-800">
          {steps.map((step, i) => {
            const left = open.filter((x) => x.step === step.id).length;
            const own = lines.filter((l) => l.step === step.id);
            return (
              <li key={step.id} className="flex items-start gap-3 py-3">
                <StepCircle state={left === 0 ? 'done' : 'open'}>{i + 1}</StepCircle>
                <div className="min-w-0 flex-1">
                  <p className="flex flex-wrap items-center gap-x-3 gap-y-1">
                    <button
                      type="button"
                      onClick={() => goToElement(toHash({ view: 'wizard', step: step.id }), [])}
                      className="inline-flex cursor-pointer items-center gap-1 text-sm font-semibold underline-offset-2 hover:underline focus-visible:outline-2 focus-visible:outline-accent-500"
                    >
                      {t.common.steps[step.id].title}
                      <ArrowRight aria-hidden className="h-3.5 w-3.5" />
                    </button>
                    {left > 0 && (
                      <span className="text-xs text-amber-800 dark:text-amber-300">
                        {t.app.openCount(left)}
                      </span>
                    )}
                  </p>
                  <dl className="mt-1 grid gap-x-6 text-sm sm:grid-cols-2">
                    {own.map((l) => (
                      <div key={l.id} className="flex flex-wrap gap-x-2">
                        <dt className="text-slate-600 dark:text-slate-400">{l.title}:</dt>
                        <dd className="min-w-0 break-words">{l.text}</dd>
                      </div>
                    ))}
                  </dl>
                </div>
              </li>
            );
          })}
        </ol>
        <p className="text-xs text-slate-600 dark:text-slate-400">{s.rest}</p>
      </FormSection>
    </SectionInfoContext>
  );
}
