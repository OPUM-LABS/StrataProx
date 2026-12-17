import { ArrowRight, BookOpen, ShieldAlert, Undo2 } from 'lucide-react';
import type { Finding } from '../../engine/rulesEngine.ts';
import { goToField } from '../../lib/focusField.ts';
import { InlineCode } from '../ui/InlineCode.tsx';
import { SEVERITY_STYLE } from './severity.ts';

interface FindingCardProps {
  finding: Finding;
  onAccept: (finding: Finding) => void;
  onRevoke: (ruleId: string) => void;
}

const action =
  'inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-xs font-medium text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-white';

export function FindingCard({ finding: f, onAccept, onRevoke }: FindingCardProps) {
  const accepted = f.status === 'accepted';
  const style = SEVERITY_STYLE[accepted ? 'accepted' : f.severity];
  const Icon = style.icon;

  return (
    <li
      className={`rounded-lg border border-l-4 border-slate-200 bg-white px-3 py-2.5 dark:border-slate-800 dark:bg-slate-950/40 ${style.border}`}
    >
      <div className="flex gap-2">
        <Icon className={`mt-0.5 h-4 w-4 shrink-0 ${style.text}`} aria-label={style.label} />
        <div className="min-w-0 flex-1">
          <p className="text-sm leading-snug font-medium">{f.title}</p>
          <p className="mt-1 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
            <InlineCode text={f.detail} />
          </p>

          {accepted && f.acceptance && (
            <blockquote className="mt-2 border-l-2 border-amber-500/50 pl-2 text-xs text-slate-700 italic dark:text-slate-300">
              “{f.acceptance.reason}”
              <span className="mt-0.5 block text-[11px] text-slate-600 dark:text-slate-400 not-italic">
                Accepted {new Date(f.acceptance.acceptedAt).toLocaleDateString()} · was {f.severity}
              </span>
            </blockquote>
          )}
          {f.acceptanceVoided && (
            <p className="mt-2 text-[11px] text-amber-700 dark:text-amber-400">
              Your earlier risk acceptance no longer applies — the inputs behind this finding
              changed.
            </p>
          )}

          <div className="mt-2 flex flex-wrap gap-1">
            <button type="button" className={action} onClick={() => goToField(f.step, f.field)}>
              <ArrowRight className="h-3 w-3" aria-hidden />
              Go to setting
            </button>
            {f.docs && (
              <a className={action} href={f.docs} target="_blank" rel="noopener noreferrer">
                <BookOpen className="h-3 w-3" aria-hidden />
                Docs
              </a>
            )}
            {f.overridable && !accepted && (
              <button type="button" className={action} onClick={() => onAccept(f)}>
                <ShieldAlert className="h-3 w-3" aria-hidden />
                Accept risk
              </button>
            )}
            {accepted && (
              <button type="button" className={action} onClick={() => onRevoke(f.ruleId)}>
                <Undo2 className="h-3 w-3" aria-hidden />
                Revoke
              </button>
            )}
          </div>
        </div>
      </div>
    </li>
  );
}
