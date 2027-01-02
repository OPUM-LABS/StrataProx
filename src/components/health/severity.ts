// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import type { Evaluation } from '../../engine/rulesEngine.ts';
import { AlertOctagon, AlertTriangle, Info, ShieldCheck, type LucideIcon } from 'lucide-react';
import type { Severity } from '../../engine/rulesEngine.ts';

/**
 * Icons and colours per severity. `label` is the English name, kept for callers not yet
 * translated; UI code should use `t.common.labels.severity` / `t.health.acceptedRisk`.
 */
export const SEVERITY_STYLE: Record<
  Severity | 'accepted',
  { icon: LucideIcon; label: string; text: string; border: string; chip: string }
> = {
  critical: {
    icon: AlertOctagon,
    label: 'Critical',
    text: 'text-red-600 dark:text-red-400',
    border: 'border-l-red-500 dark:border-l-red-500',
    chip: 'bg-red-500/10 text-red-700 dark:text-red-300',
  },
  warning: {
    icon: AlertTriangle,
    label: 'Warning',
    text: 'text-amber-700 dark:text-amber-400',
    border: 'border-l-amber-500 dark:border-l-amber-500',
    chip: 'bg-amber-500/10 text-amber-700 dark:text-amber-300',
  },
  info: {
    icon: Info,
    label: 'Recommendation',
    text: 'text-blue-600 dark:text-blue-400',
    border: 'border-l-blue-500 dark:border-l-blue-500',
    chip: 'bg-blue-500/10 text-blue-700 dark:text-blue-300',
  },
  accepted: {
    icon: ShieldCheck,
    label: 'Accepted risk',
    text: 'text-amber-700 dark:text-amber-400',
    border: 'border-l-amber-500/60 dark:border-l-amber-500/60',
    chip: 'bg-slate-500/10 text-slate-700 dark:text-slate-300',
  },
};

export type ScoreVerdict =
  'critical' | 'questions' | 'healthy' | 'accepted' | 'attention' | 'atRisk';

/** Nothing is open, and what the score lacks is accepted. */
export const settled = ({ critical, warning, accepted }: Evaluation['counts']): boolean =>
  critical + warning === 0 && accepted > 0;

/** Verdict key (label: `t.health.score.verdict[verdict]`) and colours for a health score. */
export function scoreVerdict(
  score: number,
  hasCritical: boolean,
  /** Nothing is open: what the score lacks are risks somebody answers for. */
  isSettled = false,
  /** What open questions cost: a number that is low for them alone is no risk yet. */
  asked = 0,
): { verdict: ScoreVerdict; color: string; text: string } {
  const red = 'text-red-700 dark:text-red-400';
  if (hasCritical) return { verdict: 'critical', color: '#dc2626', text: red };
  if (
    asked > 0 &&
    score < 85 &&
    scoreVerdict(score + asked, false, isSettled).verdict !==
      scoreVerdict(score, false, isSettled).verdict
  )
    // prettier-ignore
    return { verdict: 'questions', color: '#d97706', text: 'text-amber-700 dark:text-amber-400' };
  if (score >= 85)
    return { verdict: 'healthy', color: '#3f8a5e', text: 'text-emerald-700 dark:text-emerald-400' };
  if (isSettled)
    return {
      verdict: 'accepted',
      color: '#3f8a5e',
      text: 'text-emerald-700 dark:text-emerald-400',
    };
  if (score >= 60)
    return { verdict: 'attention', color: '#d97706', text: 'text-amber-700 dark:text-amber-400' };
  return { verdict: 'atRisk', color: '#dc2626', text: red };
}
