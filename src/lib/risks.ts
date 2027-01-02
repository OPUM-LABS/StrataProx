// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import type { Finding } from '../engine/rulesEngine.ts';
import { MESSAGES } from '../i18n/messages.ts';
import type { Locale } from '../i18n/types.ts';
import type { Routine } from './routines.ts';

/**
 * Accepted risks with a day to look at them again. On the Operation page, in the nightly mail and
 * in the calendar they are like a task that comes once. Pure.
 */

/** The day has come. */
export const reviewDue = (f: Finding, today: string): boolean =>
  f.status === 'accepted' && f.acceptance?.review !== undefined && f.acceptance.review <= today;

/** The accepted risks that have such a day, the next one first. */
export const reviewsOf = (findings: readonly Finding[]): Finding[] =>
  findings
    .filter((f) => f.status === 'accepted' && f.acceptance?.review)
    .sort((a, b) => a.acceptance!.review!.localeCompare(b.acceptance!.review!));

export const riskRoutines = (
  findings: readonly Finding[],
  today: string,
  locale: Locale,
): Routine[] =>
  reviewsOf(findings).map((f) => {
    const { reason, by, review } = f.acceptance!;
    const id = `risk.${f.ruleId}`;
    return {
      step: {
        ...{ id, key: id, phase: 'operate', kind: 'hand', files: [] },
        title: MESSAGES[locale].health.review.task(f.title),
        detail: reason,
        ...(by ? { who: by } : {}),
      },
      ...{ every: null, last: null, due: review! },
      state: review! < today ? 'overdue' : review === today ? 'today' : 'later',
    };
  });
