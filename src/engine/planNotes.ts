// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { MESSAGES } from '../i18n/messages.ts';
import type { Locale } from '../i18n/types.ts';
import type { ProjectConfig } from '../model/schema.ts';
import type { NetworkPlan } from './networkGenerator.ts';
import { wayNow } from './networkWays.ts';
import { planNotes } from './perServer.ts';

/** The notes of the plan for whoever reads it: ports that follow from a way are not arranged by hand. */
export function notesOf(config: ProjectConfig, plan: NetworkPlan, locale: Locale): string[] {
  const notes = planNotes(config, plan, locale);
  const byHand = MESSAGES[locale].engine.network.notes.manualLayout;
  return notes.some((n) => n.endsWith(byHand)) && wayNow(config) !== null
    ? notes.filter((n) => !n.endsWith(byHand))
    : notes;
}
