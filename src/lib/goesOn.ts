// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { buildChangePlan } from '../engine/changePlan.ts';
import type { Locale } from '../i18n/types.ts';
import type { Change, PausedChange, ProjectData } from '../model/schema.ts';
import type { GoesOn } from '../store/changeNews.ts';

/** The titles of the steps of a waiting change that are done, in the order of its plan. */
export function waitingSteps(p: PausedChange, servers: ProjectData['servers'], locale: Locale) {
  const plan = buildChangePlan(p.config, p.change, locale, servers, undefined, p.guests);
  return plan.change.filter((s) => p.ticks[s.key] === true).map((s) => s.title);
}

/** What goes on after `ended`, and which of its steps are open again. */
export function goesOnAfter(ended: Change, now: ProjectData, locale: Locale): GoesOn | null {
  const { paused } = ended;
  const { change } = now;
  if (!paused || !change || change.startedAt !== paused.change.startedAt) return null;
  const plan = buildChangePlan(now.config, change, locale, now.servers, now.backupServer, now.guests); // prettier-ignore
  return {
    name: change.name,
    again: [...plan.before, ...plan.change]
      .filter((s) => paused.ticks[s.key] === true && now.checklistState[s.key] !== true)
      .map(({ key, title }) => ({ key, title })),
  };
}
