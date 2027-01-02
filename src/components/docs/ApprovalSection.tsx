// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { useDraft } from '../../store/useDraft.ts';
import { BadgeCheck, TriangleAlert } from 'lucide-react';
import { useState } from 'react';
import { approvalOf, approvedBy } from '../../engine/approval.ts';
import { useEvaluation } from '../../engine/useEvaluation.ts';
import { liveWarnings, problemsOf } from '../../lib/operation.ts';
import { useClusterState } from '../operation/useOperation.ts';
import { openItemText } from '../../engine/openItems.ts';
import { keyLabel } from '../../engine/whatChanged.ts';
import { useDateLocale, useT } from '../../i18n/index.ts';
import { pickProjectData, useProject } from '../../store/projectStore.ts';
import { useProjectSync } from '../../store/serviceProjects.ts';
import { useMayEdit } from '../../store/useMayEdit.ts';
import { Button } from '../ui/Button.tsx';
import { Field, inputClass } from '../ui/Field.tsx';
import { FormSection } from '../ui/FormSection.tsx';
import { SectionInfoContext } from '../ui/sectionInfo.ts';
import { goToOpenItem } from '../wizard/goToOpenItem.ts';
import { useOpenItems } from '../wizard/useOpenItems.ts';

/** So many are named; the design has them all. */
const SHOWN = 5;
const muted = 'text-xs text-slate-600 dark:text-slate-400';

/**
 * Whoever has checked the plan stands for it with their name: the documents then say so instead
 * of “without warranty”. A change of the design ends it.
 */
export function ApprovalSection() {
  const t = useT();
  const a = t.output.docs.approval;
  const dates = useDateLocale();
  const project = useProject((s) => s);
  const approve = useProject((s) => s.approvePlan);
  const mayEdit = useMayEdit();
  const state = approvalOf(pickProjectData(project));
  const valid = state !== null && state.changed.length === 0;
  const names = [...new Set((state?.changed ?? []).map((k) => keyLabel(k, t)))];
  const said =
    state &&
    (valid ? a.given : a.ended)(
      approvedBy(state.approval),
      new Date(state.approval.at).toLocaleDateString(dates, { dateStyle: 'long' }),
    );
  return (
    <SectionInfoContext
      value={{ 'docs-approval': { text: said ?? a.notYet, isDefault: false, folded: true } }}
    >
      <FormSection id="docs-approval" title={a.title} description={a.intro}>
        {state && (
          <div
            role="status"
            className={`flex items-start gap-2 rounded-md border-l-4 px-3 py-2 text-sm ${valid ? 'border-emerald-600 bg-emerald-50 dark:border-emerald-500 dark:bg-emerald-500/10' : 'border-amber-500 bg-amber-50 dark:bg-amber-500/10'}`}
          >
            {valid ? (
              <BadgeCheck
                className="mt-0.5 h-4 w-4 shrink-0 text-emerald-700 dark:text-emerald-400"
                aria-hidden
              />
            ) : (
              <TriangleAlert
                className="mt-0.5 h-4 w-4 shrink-0 text-amber-700 dark:text-amber-400"
                aria-hidden
              />
            )}
            <div className="min-w-0">
              <p className="font-semibold wrap-anywhere">{said}</p>
              {!valid && (
                <p>
                  {a.changed(names.slice(0, SHOWN).join(', '))}
                  {names.length > SHOWN && ` ${t.projects.whatChanged.more(names.length - SHOWN)}`}
                </p>
              )}
            </div>
          </div>
        )}
        {project.change && !project.preparing && (
          <p className="text-sm font-medium">{a.notTheChange(project.change.name)}</p>
        )}
        {mayEdit &&
          (valid ? (
            <Button className="w-fit" onClick={() => approve(null)}>
              {a.takeBack}
            </Button>
          ) : (
            <ApproveForm
              key={state?.approval.at ?? ''}
              again={state !== null}
              onApprove={approve}
            />
          ))}
      </FormSection>
    </SectionInfoContext>
  );
}

function ApproveForm({
  again,
  onApprove,
}: {
  again: boolean;
  onApprove: (who: { name: string; company: string }) => void;
}) {
  const t = useT();
  const a = t.output.docs.approval;
  const open = useOpenItems();
  const running = useProject((s) => s.config.meta.running === true);
  const { findings } = useEvaluation();
  const today = useClusterState();
  /** What is wrong on the servers right now, as Today and the record say it. */
  const broken = running
    ? [...problemsOf(today).map((l) => l.brief?.text ?? l.text.replace(/ `[^`]+`$/, '')), ...liveWarnings(findings).map((f) => f.title)] // prettier-ignore
    : [];
  const { me } = useProjectSync();
  const before = useProject((s) => s.approval);
  const prepared = useProject((s) => s.config.report.company);
  const [name, setName, nameSaved] = useDraft('approval name', before?.name ?? me);
  const [company, setCompany, companySaved] = useDraft('approval company', before?.company ?? prepared); // prettier-ignore
  const [checked, setChecked] = useState(false);
  return (
    <form
      className="flex flex-col gap-3"
      onSubmit={(e) => {
        e.preventDefault();
        if (!checked || !name.trim()) return;
        onApprove({ name, company });
        nameSaved();
        companySaved();
      }}
    >
      {broken.length > 0 && (
        <div className="flex flex-col gap-1 text-sm">
          <p className="font-medium text-red-700 dark:text-red-400">{a.broken(broken.length)}</p>
          <ul className="list-disc pl-4">
            {broken.map((x) => (
              <li key={x} className="wrap-anywhere">
                {x}
              </li>
            ))}
          </ul>
        </div>
      )}
      {open.length > 0 && (
        <div className="flex flex-col gap-1 text-sm">
          <p className="font-medium">{a.open(open.length)}</p>
          <ul className="list-disc pl-4">
            {open.map((i, n) => (
              <li key={n}>
                <button
                  type="button"
                  onClick={() => goToOpenItem(i)}
                  className="cursor-pointer text-left font-medium text-accent-700 underline underline-offset-2 focus-visible:outline-2 focus-visible:outline-accent-500 dark:text-accent-400"
                >
                  {openItemText(i, t).title}
                </button>
              </li>
            ))}
          </ul>
          <p className={muted}>{a.openText}</p>
        </div>
      )}
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label={a.name}>
          {(id) => (
            <input
              id={id}
              value={name}
              required
              maxLength={120}
              autoComplete="name"
              onChange={(e) => setName(e.target.value)}
              className={inputClass}
            />
          )}
        </Field>
        <Field label={a.company}>
          {(id) => (
            <input
              id={id}
              value={company}
              maxLength={120}
              autoComplete="organization"
              onChange={(e) => setCompany(e.target.value)}
              className={inputClass}
            />
          )}
        </Field>
      </div>
      <label className="flex items-start gap-2 text-sm">
        <input
          type="checkbox"
          checked={checked}
          onChange={(e) => setChecked(e.target.checked)}
          className="mt-0.5 h-4 w-4 shrink-0 accent-accent-500"
        />
        {a.confirm}
      </label>
      <Button type="submit" className="w-fit" disabled={!checked || !name.trim()}>
        {again ? a.again : a.approve}
      </Button>
      <p className={muted}>{a.note}</p>
    </form>
  );
}
