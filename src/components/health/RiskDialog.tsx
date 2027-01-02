// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { ShieldAlert } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import type { Finding } from '../../engine/rulesEngine.ts';
import { useDateLocale, useT } from '../../i18n/index.ts';
import { showDay } from '../../lib/days.ts';
import { acceptedBy, rememberAcceptedBy } from '../../lib/recordedBy.ts';
import { dueAfter, localDay } from '../../lib/routines.ts';
import type { RiskAcceptance } from '../../model/schema.ts';
import { Button } from '../ui/Button.tsx';
import { Field, inputClass } from '../ui/Field.tsx';
import { InlineCode } from '../ui/InlineCode.tsx';
import { Segmented } from '../ui/Segmented.tsx';
import { FindingItems } from './FindingItems.tsx';
import { SEVERITY_STYLE } from './severity.ts';
import { useDismiss } from '../ui/useDismiss.ts';

export type Decision = Pick<RiskAcceptance, 'reason' | 'by' | 'review'>;

const REVIEWS = ['quarter', 'halfYear', 'year', 'day', 'never'] as const;
type Review = (typeof REVIEWS)[number];

interface RiskDialogProps {
  finding: Finding | null;
  onConfirm: (finding: Finding, decision: Decision) => void;
  onClose: () => void;
}

const MIN_REASON = 3;

/**
 * Modal "I understand the risk" dialog (PLAN.md §6.1). Uses native <dialog> for focus trapping.
 * For a risk that is accepted already, the earlier decision is filled in. A critical finding needs
 * the name of who takes the responsibility.
 */
export function RiskDialog({ finding, onConfirm, onClose }: RiskDialogProps) {
  const t = useT();
  const ref = useRef<HTMLDialogElement>(null);
  const dismiss = useDismiss(ref);
  const [reason, setReason] = useState('');
  const [understood, setUnderstood] = useState(false);
  const [by, setBy] = useState('');
  const [review, setReview] = useState<Review>('year');
  const [day, setDay] = useState('');
  const dates = useDateLocale();
  const d = t.health.dialog;

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (finding && !dialog.open) {
      setReason(finding.acceptance?.reason ?? '');
      setUnderstood(false);
      setBy(finding.acceptance?.by ?? acceptedBy());
      setReview('year');
      setDay('');
      dialog.showModal();
    } else if (!finding && dialog.open) {
      dialog.close();
    }
  }, [finding]);

  const today = localDay();
  const on = review === 'never' ? '' : review === 'day' ? day : dueAfter(today, review);
  const critical = finding?.severity === 'critical';
  const valid =
    reason.trim().length >= MIN_REASON &&
    understood &&
    (!critical || by.trim() !== '') &&
    (review === 'never' || on > today);
  const again = finding?.status === 'accepted';
  const style = finding ? SEVERITY_STYLE[finding.severity] : null;

  return (
    <dialog
      ref={ref}
      {...dismiss}
      onClose={onClose}
      aria-labelledby="risk-dialog-title"
      className="m-auto w-[min(32rem,calc(100vw-2rem))] rounded-xl border border-slate-200 bg-white p-0 text-slate-900 backdrop:bg-slate-950/60 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
    >
      {finding && style && (
        <form
          method="dialog"
          className="flex flex-col gap-4 p-5"
          onSubmit={(e) => {
            if (!valid) {
              e.preventDefault();
              return;
            }
            if (by.trim()) rememberAcceptedBy(by.trim());
            onConfirm(finding, {
              reason: reason.trim(),
              ...(by.trim() ? { by: by.trim() } : {}),
              ...(on ? { review: on } : {}),
            });
          }}
        >
          <header className="flex items-start gap-3">
            <ShieldAlert className="mt-0.5 h-5 w-5 shrink-0 text-amber-500" aria-hidden />
            <div>
              <h2 id="risk-dialog-title" className="text-base font-semibold">
                {(again ? d.again : critical ? d.titleCritical : d.title)(finding.title)}
              </h2>
              <p className={`mt-0.5 text-xs font-medium ${style.text}`}>
                {t.common.labels.severity[finding.severity]}
              </p>
            </div>
          </header>

          <div className="rounded-md bg-slate-100 px-3 py-2 text-sm text-slate-700 dark:bg-slate-800/60 dark:text-slate-300">
            <p>
              <InlineCode text={finding.detail} />
            </p>
            <FindingItems key={finding.ruleId} items={finding.items} />
          </div>

          <div className="flex flex-col gap-1.5">
            <label htmlFor="risk-reason" className="text-sm font-medium">
              {t.health.dialog.justification}{' '}
              <span className="text-slate-600 dark:text-slate-400">
                {t.health.dialog.justificationHint}
              </span>
            </label>
            <textarea
              id="risk-reason"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              rows={3}
              maxLength={1000}
              placeholder={t.health.dialog.placeholder}
              className={inputClass}
            />
          </div>

          <div className="flex flex-col gap-1.5">
            <label htmlFor="risk-by" className="text-sm font-medium">
              {critical ? d.byCritical : d.by}{' '}
              <span className="text-slate-600 dark:text-slate-400">
                {critical ? d.byCriticalHint : d.byHint}
              </span>
            </label>
            <input
              id="risk-by"
              value={by}
              maxLength={80}
              required={critical}
              onChange={(e) => setBy(e.target.value)}
              className={inputClass}
            />
          </div>

          <div className="flex flex-col gap-2">
            <Segmented
              label={d.review}
              value={review}
              options={REVIEWS.map((value) => ({ value, label: d.reviews[value] }))}
              onChange={setReview}
            />
            {review === 'day' && (
              <Field label={d.day}>
                {(id) => (
                  <input
                    id={id}
                    type="date"
                    min={dueAfter(today, 'day')}
                    value={day}
                    onChange={(e) => setDay(e.target.value)}
                    className={`${inputClass} w-44!`}
                  />
                )}
              </Field>
            )}
            {(review === 'never' || on > today) && (
              <p className="text-xs text-slate-600 dark:text-slate-400">
                {on ? d.reviewOn(showDay(on, dates)) : d.reviewNever}
              </p>
            )}
          </div>

          <label className="flex cursor-pointer items-start gap-2 text-sm">
            <input
              type="checkbox"
              checked={understood}
              onChange={(e) => setUnderstood(e.target.checked)}
              className="mt-0.5 h-4 w-4 accent-amber-500"
            />
            <span>{critical ? d.understoodCritical : d.understood}</span>
          </label>

          <footer className="flex justify-end gap-2">
            <Button variant="ghost" onClick={() => ref.current?.close()}>
              {t.health.dialog.cancel}
            </Button>
            <button
              type="submit"
              disabled={!valid}
              className="inline-flex items-center gap-1.5 rounded-md bg-amber-500 px-3 py-1.5 text-sm font-medium text-slate-950 hover:bg-amber-400 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {again ? d.keep : critical ? d.confirmCritical : d.confirm}
            </button>
          </footer>
        </form>
      )}
    </dialog>
  );
}
