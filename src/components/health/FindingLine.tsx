// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import {
  ArrowRight,
  BookOpen,
  ChevronRight,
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
import { Unfold } from '../ui/Unfold.tsx';

interface FindingLineProps {
  finding: Finding;
  /** Beside its title. */
  note: string;
  /** It says when the servers were read; the page may say it already. */
  dated: boolean;
  startsOpen: boolean;
  onAccept: (finding: Finding) => void;
  onRevoke: (ruleId: string) => void;
  /** Shown on the Operation page, which it would lead to. */
  onOperation: boolean;
  /** Among the hidden recommendations. */
  hidden: boolean;
}

const action =
  'inline-flex items-center gap-1 rounded border border-slate-300 px-2 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100 hover:text-slate-900 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-white';

const open = (route: Route) => {
  window.location.hash = toHash(route);
};

/** A finding in one line; a click opens what it means, whom it is about and what to do. */
export function FindingLine({
  finding: f,
  note,
  dated,
  startsOpen,
  onAccept,
  onRevoke,
  onOperation,
  hidden,
}: FindingLineProps) {
  const t = useT();
  const dates = useDateLocale();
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
    : f.ruleId === 'live.guest-backup'
      ? { text: t.health.card.goToBackups, to: () => open({ view: 'loss' }) }
      : f.live === 'guests'
        ? {
            text: t.health.card.goToGuests,
            to: () => open({ view: 'guests' }),
          }
        : {
            text: f.live ? t.health.card.goToDetails : t.health.card.goToSetting,
            to: () => goToField(f.step, f.field, [], f.server),
          };

  return (
    <li data-finding-line={f.ruleId}>
      <details className="group/finding" open={startsOpen}>
        <summary className="grid cursor-pointer list-none grid-cols-[1rem_minmax(0,1fr)_1rem] items-start gap-x-2.5 px-3 py-2 hover:bg-slate-100 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent-500 dark:hover:bg-slate-800/60">
          <Icon className={`mt-0.5 h-4 w-4 ${style.text}`} aria-label={label} />
          <span className="flex min-w-0 flex-col gap-x-4 @lg:flex-row @lg:items-baseline @lg:justify-between">
            <span className="text-sm leading-snug font-medium">{f.title}</span>
            {note && (
              <span
                className={`text-xs wrap-anywhere @lg:max-w-1/2 @lg:text-right ${reviewNow ? 'font-semibold text-amber-800 dark:text-amber-300' : 'text-slate-600 dark:text-slate-400'}`}
              >
                {note}
              </span>
            )}
          </span>
          <ChevronRight
            className="mt-0.5 h-4 w-4 transition-transform group-open/finding:rotate-90"
            aria-hidden
          />
        </summary>
        <div className="pr-3 pb-3 pl-[2.375rem]">
          <p className="max-w-prose text-xs leading-relaxed text-slate-600 dark:text-slate-400">
            <InlineCode text={f.detail} />
          </p>
          <FindingItems items={f.items} links />

          {dated && f.readAt && (
            <p className="mt-1 text-xs text-slate-600 dark:text-slate-400">
              {t.health.card.readAt(
                new Date(f.readAt).toLocaleDateString(dates, { dateStyle: 'medium' }),
              )}
            </p>
          )}

          {accepted && f.acceptance && (
            <blockquote className="mt-2 border-l-2 border-amber-500/50 pl-2 text-xs text-slate-700 italic dark:text-slate-300">
              “{f.acceptance.reason}”
              <span className="mt-0.5 block text-xs text-slate-600 dark:text-slate-400 not-italic">
                {t.health.card.acceptedOn(
                  new Date(f.acceptance.acceptedAt).toLocaleDateString(dates, {
                    dateStyle: 'medium',
                  }),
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
            <p className="mt-2 text-xs text-amber-700 dark:text-amber-400">
              {t.health.card.acceptanceVoided}
            </p>
          )}

          <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
            {fixes.length > 0 && (
              <button
                type="button"
                className={`${action} text-accent-700! dark:text-accent-400!`}
                aria-expanded={solving}
                aria-controls={panel}
                onClick={(e) => {
                  const card = e.currentTarget.closest('li, article, section');
                  setSolving(!solving);
                  // What opens below may be past the edge of the window.
                  if (!solving)
                    requestAnimationFrame(() => card?.scrollIntoView({ block: 'nearest' }));
                }}
              >
                <Lightbulb className="h-3 w-3" aria-hidden />
                {solving ? t.health.fix.hide : t.health.fix.solve}
              </button>
            )}
            {!(runs && onOperation) && (
              <button type="button" data-go className={action} onClick={go.to}>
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
                {f.guide === 'ups' ? t.ups.link : t.guided.nics.open}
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
                {f.severity === 'critical'
                  ? t.health.card.acceptCritical
                  : t.health.card.acceptRisk}
              </button>
            )}
            {!f.overridable && f.severity !== 'info' && (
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
          <Unfold open={solving && fixes.length > 0}>
            <FixPanel id={panel} fixes={fixes} />
          </Unfold>
        </div>
      </details>
    </li>
  );
}
