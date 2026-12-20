import { ShieldAlert } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import type { Finding } from '../../engine/rulesEngine.ts';
import { useT } from '../../i18n/index.ts';
import { Button } from '../ui/Button.tsx';
import { inputClass } from '../ui/Field.tsx';
import { InlineCode } from '../ui/InlineCode.tsx';
import { FindingItems } from './FindingItems.tsx';
import { SEVERITY_STYLE } from './severity.ts';

interface RiskDialogProps {
  finding: Finding | null;
  onConfirm: (finding: Finding, reason: string) => void;
  onClose: () => void;
}

const MIN_REASON = 3;

/** Modal "I understand the risk" dialog (PLAN.md §6.1). Uses native <dialog> for focus trapping. */
export function RiskDialog({ finding, onConfirm, onClose }: RiskDialogProps) {
  const t = useT();
  const ref = useRef<HTMLDialogElement>(null);
  const [reason, setReason] = useState('');
  const [understood, setUnderstood] = useState(false);

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (finding && !dialog.open) {
      setReason('');
      setUnderstood(false);
      dialog.showModal();
    } else if (!finding && dialog.open) {
      dialog.close();
    }
  }, [finding]);

  const valid = reason.trim().length >= MIN_REASON && understood;
  const style = finding ? SEVERITY_STYLE[finding.severity] : null;

  return (
    <dialog
      ref={ref}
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
            onConfirm(finding, reason.trim());
          }}
        >
          <header className="flex items-start gap-3">
            <ShieldAlert className="mt-0.5 h-5 w-5 shrink-0 text-amber-500" aria-hidden />
            <div>
              <h2 id="risk-dialog-title" className="text-base font-semibold">
                {t.health.dialog.title(finding.title)}
              </h2>
              <p className={`mt-0.5 text-xs font-medium ${style.text}`}>
                {t.common.labels.severity[finding.severity]}
              </p>
            </div>
          </header>

          <div className="rounded-md bg-slate-100 px-3 py-2 text-sm text-slate-700 dark:bg-slate-950 dark:text-slate-300">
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

          <label className="flex cursor-pointer items-start gap-2 text-sm">
            <input
              type="checkbox"
              checked={understood}
              onChange={(e) => setUnderstood(e.target.checked)}
              className="mt-0.5 h-4 w-4 accent-amber-500"
            />
            <span>{t.health.dialog.understood}</span>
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
              {t.health.dialog.confirm}
            </button>
          </footer>
        </form>
      )}
    </dialog>
  );
}
