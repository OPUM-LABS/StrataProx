// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { describedProject } from '../engine/asBuilt.ts';
import { contextOf } from '../engine/report/build.ts';
import { openPoints, type OpenPoint } from '../engine/report/openPoints.ts';
import type { Finding } from '../engine/rulesEngine.ts';
import { MESSAGES } from '../i18n/messages.ts';
import type { Locale } from '../i18n/types.ts';
import type { ProjectData } from '../model/schema.ts';
import { riskRoutines } from './risks.ts';
import { localDay, type Routine } from './routines.ts';

/**
 * What both sides agreed on at the handover comes up on its day: an open point with somebody and a day
 * is like a task that comes once, in Tasks, on Today, in the nightly mail, on the cards of the
 * projects and in the calendar (round 28). Tasks that are points as well take name and day from
 * there themselves (`routinesOf`). Pure.
 */

/** A task of its own already, or a risk with a day of its own. */
const isTask = (p: OpenPoint): boolean =>
  p.kind === 'accepted' || p.kind === 'own' || p.kind === 'step' || p.key.startsWith('missing:never:'); // prettier-ignore

type Of = ProjectData;

export function pointRoutines(project: Of, now: Date, locale: Locale): Routine[] {
  // Most projects have none: then nothing is worked out.
  const notes = Object.values(project.handover?.points ?? {});
  if (!notes.some((n) => n.until && !n.settled)) return [];
  const today = localDay(now);
  return openPoints(contextOf(describedProject(project), locale), now.getTime())
    .filter((p) => p.until !== null && !isTask(p))
    .map((p): Routine => ({
      step: {
        ...{ id: 'agreed', key: `agreed.${p.key}`, phase: 'operate', kind: 'hand', files: [] },
        title: p.text,
        detail: MESSAGES[locale].output.operation.agreed.text,
        ...(p.who ? { who: p.who } : {}),
      },
      ...{ every: null, last: null, due: p.until },
      state: p.until! < today ? 'overdue' : p.until === today ? 'today' : 'later',
    }))
    .sort((a, b) => a.due!.localeCompare(b.due!));
}

/** Everything with a day that is no task of the plan: accepted risks, and what was agreed on. */
export const datedRoutines = (
  project: Of,
  findings: readonly Finding[],
  now: Date,
  locale: Locale,
): Routine[] => [
  ...riskRoutines(findings, localDay(now), locale),
  ...pointRoutines(project, now, locale),
];
export const isAgreed = (r: Routine): boolean => r.step.id === 'agreed';
