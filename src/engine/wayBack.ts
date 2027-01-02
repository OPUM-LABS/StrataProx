// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { MESSAGES } from '../i18n/messages.ts';
import type { Locale } from '../i18n/types.ts';
import type { Guest } from '../model/guests.ts';
import type { Change, ProjectConfig } from '../model/schema.ts';
import type { ServerFacts } from '../model/serverFacts.ts';
import { buildChangePlan } from './changePlan.ts';
import type { PlanStep } from './deploymentPlan.ts';

/**
 * What takes the done steps of a change back that is given up: the same steps of the plan that leads
 * from its target to the design before. Only where the same step is in both; the rest is a matter for
 * a person. Until round 30 it only said “take it back by hand”. Pure.
 */
export function wayBack(
  target: ProjectConfig,
  change: Change,
  did: readonly PlanStep[],
  servers: Record<string, ServerFacts>,
  guests: readonly Guest[],
  locale: Locale,
): { undo: string[]; about: string[] } {
  const about = did.map((s) => s.id);
  if (change.repair || did.length === 0) return { undo: [], about };
  const { change: back } = buildChangePlan(
    change.before,
    { name: change.name, startedAt: change.startedAt, before: target, guests: [...guests] }, // prettier-ignore
    locale,
    servers,
    undefined,
    change.guests ?? guests,
  );
  const undo = back.filter((s) => about.includes(s.id)).flatMap((s) => (s.commands ? [`# ${s.title}`, ...s.commands.split('\n')] : [])); // prettier-ignore
  // What this does not cover is said as well: a list that looks whole would end too early (round 31).
  const rest = did
    .filter((s) => !back.some((b) => b.id === s.id && b.commands))
    .map((s) => s.title);
  if (undo.length > 0 && rest.length > 0) undo.push(`# ${MESSAGES[locale].engine.change.log.byHand(rest.join('; '))}`.slice(0, 300)); // prettier-ignore
  // Half of it would be worse than none.
  return { undo: undo.length <= 20 && undo.every((x) => x.length <= 300) ? undo : [], about };
}
