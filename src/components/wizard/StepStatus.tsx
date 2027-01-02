// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { isOpenWarning } from '../../engine/designCheck.ts';
import { ArrowDown, ArrowRight, Check, TriangleAlert } from 'lucide-react';
import { useEvaluation } from '../../engine/useEvaluation.ts';
import { goToField } from '../../lib/focusField.ts';
import { useT } from '../../i18n/index.ts';
import type { WizardStep } from '../../lib/hashNav.ts';
import { useProject } from '../../store/projectStore.ts';
import { Button } from '../ui/Button.tsx';
import { laterId } from '../../engine/haveAnswers.ts';
import { openItemText, type ConfirmId, type OpenItem } from '../../engine/openItems.ts';
import { isAbout } from '../../lib/fieldMarks.ts';
import { goToOpenItem } from './goToOpenItem.ts';
import { STEP_META } from './steps.ts';
import { useOpenItems } from './useOpenItems.ts';

/** Nobody has to know these yet; the deployment plan asks again. */
const ASKED_LATER: ReadonlySet<ConfirmId> = new Set(['addresses', 'jacks', 'asOne']);

/** What this step still needs, one thing at a time, and where to go once it has it all. */
export function StepStatus({
  step,
  onNavigate,
  onFinish,
}: {
  step: WizardStep;
  onNavigate: (step: WizardStep) => void;
  onFinish: () => void;
}) {
  const t = useT();
  const s = t.wizard.guide.status;
  const confirm = useProject((x) => x.confirmDesign);
  const steps = STEP_META;
  const items = useOpenItems();
  const all = items.filter((i) => !(i.kind === 'confirm' && i.later));
  const in_ = (i: OpenItem, id: WizardStep) =>
    i.step === id || (i.kind === 'finding' && isAbout(i.finding, id));
  const here = all.filter((i) => in_(i, step));
  const first = here[0];
  const name = (id: WizardStep) => t.common.steps[id].title;
  // What the servers themselves report is nothing to enter, and still not in order.
  const reported = useEvaluation().findings.filter((f) => f.live && isOpenWarning(f)); // prettier-ignore
  const troubles = reported.filter((f) => f.step === step);
  /** The same number as beside the step on the left. */
  const openIn = (id: WizardStep) =>
    all.filter((i) => in_(i, id)).length + reported.filter((f) => f.step === id).length;

  // One of them can be an open item of its own already.
  const others = troubles.filter((f) => !here.some((i) => i.kind === 'finding' && i.finding.ruleId === f.ruleId)); // prettier-ignore

  if (first) {
    const { title, text } = openItemText(first, t);
    const said = first.kind === 'confirm' ? s.confirm[first.id] : undefined;
    /** What is asked with a choice of answers is answered where it stands. */
    const right = said && 'right' in said ? String(said.right) : '';
    return (
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-md border-l-4 border-accent-500 bg-accent-50 dark:bg-accent-500/10 px-4 py-3 print:hidden">
        <div className="min-w-0 flex-1 basis-72" role="status">
          <p className="text-xs text-slate-600 dark:text-slate-400">
            {s.open(here.length + others.length)}
          </p>
          <p className="text-sm font-semibold">{title}</p>
          {text && <p className="mt-0.5 text-sm">{text}</p>}
        </div>
        <div className="flex flex-wrap gap-2">
          {first.kind === 'confirm' && right !== '' && (
            <Button onClick={() => confirm(first.id)}>{right}</Button>
          )}
          {first.kind === 'confirm' && ASKED_LATER.has(first.id) && (
            <Button onClick={() => confirm(laterId(first.id))}>{t.netStart.have.unknown}</Button>
          )}
          <Button
            icon={<ArrowDown className="h-4 w-4" aria-hidden />}
            onClick={() => goToOpenItem(first)}
          >
            {t.service.deploy.guide.go}
          </Button>
        </div>
        {here.length + others.length > 1 && (
          <ul aria-label={s.also} className="w-full text-sm">
            {here.slice(1).map((item) => (
              <li key={`${item.kind} ${item.kind === 'finding' ? item.finding.ruleId : item.id}`}>
                <button
                  type="button"
                  className="cursor-pointer py-0.5 text-left underline underline-offset-2 hover:text-accent-700 focus-visible:outline-2 focus-visible:outline-accent-500 dark:hover:text-accent-400"
                  onClick={() => goToOpenItem(item)}
                >
                  {openItemText(item, t).title}
                </button>
              </li>
            ))}
            {others.map((f) => (
              <li key={f.ruleId}>
                <button
                  type="button"
                  className="cursor-pointer py-0.5 text-left underline underline-offset-2 hover:text-accent-700 focus-visible:outline-2 focus-visible:outline-accent-500 dark:hover:text-accent-400"
                  onClick={() => goToField(f.step, f.field, [], f.server)}
                >
                  {f.title}
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
    );
  }
  const [worst] = troubles;
  if (worst)
    return (
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-md border-l-4 border-amber-500 bg-amber-50 dark:bg-amber-500/10 px-4 py-3 print:hidden">
        <div className="flex min-w-0 flex-1 basis-72 items-start gap-2" role="status">
          <TriangleAlert
            aria-hidden
            className="mt-0.5 h-5 w-5 shrink-0 text-amber-700 dark:text-amber-400"
          />
          <div className="min-w-0">
            <p className="text-xs text-slate-600 dark:text-slate-400">
              {s.troubles(troubles.length)}
            </p>
            <p className="text-sm font-semibold">{worst.title}</p>
          </div>
        </div>
        <Button
          icon={<ArrowDown className="h-4 w-4" aria-hidden />}
          onClick={() => goToField(worst.step, worst.field)}
        >
          {t.service.deploy.guide.go}
        </Button>
      </div>
    );
  // The next step in order that still needs something, from here on and then from the start.
  const at = steps.findIndex((x) => x.id === step);
  const order = [...steps.slice(at + 1), ...steps.slice(0, at)];
  const next = order.find((x) => openIn(x.id) > 0);
  /** What somebody does not know yet is asked again before anything is set up. */
  const later = items.some((i) => i.kind === 'confirm' && i.later && in_(i, step));
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 rounded-md border-l-4 border-emerald-600 bg-emerald-50 dark:bg-emerald-500/10 px-4 py-3 dark:border-emerald-500 print:hidden">
      <p className="flex min-w-0 flex-1 basis-72 items-center gap-2 text-sm" role="status">
        <Check aria-hidden className="h-5 w-5 shrink-0 text-emerald-600 dark:text-emerald-400" />
        {later ? s.later : next ? s.clear : s.complete}
      </p>
      <Button
        icon={<ArrowRight className="h-4 w-4" aria-hidden />}
        onClick={() => (next ? onNavigate(next.id) : onFinish())}
      >
        {next ? s.goOn(name(next.id), openIn(next.id)) : t.common.viewDeploymentPlan}
      </Button>
    </div>
  );
}
