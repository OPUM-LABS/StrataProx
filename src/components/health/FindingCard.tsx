import {
  ArrowRight,
  BookOpen,
  Eye,
  EyeOff,
  Lightbulb,
  ShieldAlert,
  Undo2,
  Wrench,
} from 'lucide-react';
import type { Finding } from '../../engine/rulesEngine.ts';
import { useDateLocale, useT } from '../../i18n/index.ts';
import { useId, useState } from 'react';
import { consequenceOf } from '../../engine/rules/consequence.ts';
import { showDay } from '../../lib/days.ts';
import { goToField } from '../../lib/focusField.ts';
import { reviewDue } from '../../lib/risks.ts';
import { localDay } from '../../lib/routines.ts';
import { toHash, type Route } from '../../lib/hashNav.ts';
import { useProject } from '../../store/projectStore.ts';
import { InlineCode } from '../ui/InlineCode.tsx';
import { FixPanel } from './FixPanel.tsx';
import { useFixes } from './useFixes.ts';
import { FindingItems } from './FindingItems.tsx';
import { SEVERITY_STYLE } from './severity.ts';

interface FindingCardProps {
  finding: Finding;
  onAccept: (finding: Finding) => void;
  onRevoke: (ruleId: string) => void;
  /** Shown on the Operation page, which it would lead to. */
  onOperation?: boolean;
  /** Among the hidden recommendations. */
  hidden?: boolean;
}

const action =
  'inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-xs font-medium text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-white';

const open = (route: Route) => {
  window.location.hash = toHash(route);
};

export function FindingCard({
  finding: f,
  onAccept,
  onRevoke,
  onOperation = false,
  hidden = false,
}: FindingCardProps) {
  const t = useT();
  const dates = useDateLocale();
  const mode = useProject((s) => s.config.meta.mode);
  const hide = useProject((s) => s.hideCheck);
  const accepted = f.status === 'accepted';
  const label = accepted ? t.health.acceptedRisk : t.common.labels.severity[f.severity];
  const style = SEVERITY_STYLE[accepted ? 'accepted' : f.severity];
  const Icon = style.icon;
  const by = f.acceptance?.by;
  const review = f.acceptance?.review;
  const reviewNow = reviewDue(f, localDay());
  const fixes = useFixes(f);
  const [solving, setSolving] = useState(false);
  const panel = useId();
  // No setting repairs a server: where it says how it runs.
  const runs = f.live === 'servers' && !f.field;
  const go = runs
    ? {
        text: t.health.card.goToOperation,
        to: () => open({ view: 'operation' }),
      }
    : f.live === 'guests'
      ? {
          text: t.health.card.goToGuests,
          to: () => open({ view: 'guests' }),
        }
      : {
          text: f.live ? t.health.card.goToDetails : t.health.card.goToSetting,
          to: () => goToField(f.step, f.field, mode),
        };

  return (
    <li
      className={`rounded-lg border border-l-4 border-slate-200 bg-white px-3 py-2.5 dark:border-slate-800 dark:bg-slate-950/40 ${style.border}`}
    >
      <div className="flex gap-2">
        <Icon className={`mt-0.5 h-4 w-4 shrink-0 ${style.text}`} aria-label={label} />
        <div className="min-w-0 flex-1">
          <p className="text-sm leading-snug font-medium">{f.title}</p>
          {!accepted && f.severity !== 'info' && (
            <p className={`mt-0.5 text-xs font-medium ${style.text}`}>
              {t.health.consequence[consequenceOf(f.ruleId)]}
            </p>
          )}
          <p className="mt-1 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
            <InlineCode text={f.detail} />
          </p>
          <FindingItems items={f.items} links />

          {f.readAt && (
            <p className="mt-1 text-[11px] text-slate-600 dark:text-slate-400">
              {t.health.card.readAt(new Date(f.readAt).toLocaleDateString(dates))}
            </p>
          )}

          {accepted && f.acceptance && (
            <blockquote className="mt-2 border-l-2 border-amber-500/50 pl-2 text-xs text-slate-700 italic dark:text-slate-300">
              “{f.acceptance.reason}”
              <span className="mt-0.5 block text-[11px] text-slate-600 dark:text-slate-400 not-italic">
                {t.health.card.acceptedOn(
                  new Date(f.acceptance.acceptedAt).toLocaleDateString(dates),
                  f.severity,
                )}
                {by && ` · ${t.health.review.by(by)}`}
              </span>
            </blockquote>
          )}
          {accepted && review && (
            <p
              className={`mt-1 text-xs ${reviewNow ? 'font-semibold text-amber-800 dark:text-amber-300' : 'text-slate-600 dark:text-slate-400'}`}
            >
              {t.health.review[reviewNow ? 'since' : 'on'](showDay(review, dates))}
            </p>
          )}
          {f.acceptanceVoided && (
            <p className="mt-2 text-[11px] text-amber-700 dark:text-amber-400">
              {f.severity === 'critical'
                ? t.health.card.acceptanceVoidedCritical
                : t.health.card.acceptanceVoided}
            </p>
          )}

          <div className="mt-2 flex flex-wrap gap-1">
            {fixes.length > 0 && (
              <button
                type="button"
                className={`${action} text-accent-700! dark:text-accent-400!`}
                aria-expanded={solving}
                aria-controls={panel}
                onClick={() => setSolving(!solving)}
              >
                <Lightbulb className="h-3 w-3" aria-hidden />
                {solving ? t.health.fix.hide : t.health.fix.solve}
              </button>
            )}
            {!(runs && onOperation) && (
              <button type="button" className={action} onClick={go.to}>
                <ArrowRight className="h-3 w-3" aria-hidden />
                {go.text}
              </button>
            )}
            {f.guide && (
              <a
                className={action}
                href={toHash({ view: f.guide })}
                onClick={() => window.scrollTo({ top: 0 })}
              >
                <Wrench className="h-3 w-3" aria-hidden />
                {t.ups.link}
              </a>
            )}
            {f.docs && (
              <a className={action} href={f.docs} target="_blank" rel="noopener noreferrer">
                <BookOpen className="h-3 w-3" aria-hidden />
                {t.health.card.docs}
              </a>
            )}
            {f.overridable && !accepted && (
              <button type="button" className={action} onClick={() => onAccept(f)}>
                <ShieldAlert className="h-3 w-3" aria-hidden />
                {t.health.card.acceptRisk}
              </button>
            )}
            {f.severity === 'critical' && (
              <span className="px-1.5 py-0.5 text-xs text-slate-600 dark:text-slate-400">
                {t.health.card.mustFix}
              </span>
            )}
            {f.severity === 'info' && (
              <button
                type="button"
                className={action}
                aria-label={`${hidden ? t.health.card.unhide : t.health.card.hide}: ${f.title}`}
                onClick={() => hide(f.ruleId, hidden ? null : f.fingerprint)}
              >
                {hidden ? (
                  <Eye className="h-3 w-3" aria-hidden />
                ) : (
                  <EyeOff className="h-3 w-3" aria-hidden />
                )}
                {hidden ? t.health.card.unhide : t.health.card.hide}
              </button>
            )}
            {accepted && (
              <button
                type="button"
                className={`${action} ${reviewNow ? 'text-accent-700! dark:text-accent-400!' : ''}`}
                onClick={() => onAccept(f)}
              >
                <ShieldAlert className="h-3 w-3" aria-hidden />
                {t.health.card.decideAgain}
              </button>
            )}
            {accepted && (
              <button type="button" className={action} onClick={() => onRevoke(f.ruleId)}>
                <Undo2 className="h-3 w-3" aria-hidden />
                {t.health.card.revoke}
              </button>
            )}
          </div>
          {solving && fixes.length > 0 && <FixPanel id={panel} fixes={fixes} />}
        </div>
      </div>
    </li>
  );
}
