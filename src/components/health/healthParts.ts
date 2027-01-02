// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import type { Evaluation, Finding, FindingItem } from '../../engine/rulesEngine.ts';
import { consequenceOf, type Consequence } from '../../engine/rules/consequence.ts';
import { reviewsOf } from '../../lib/risks.ts';

/** The findings as the health page shows them; its left column has the same parts. */
export interface HealthParts {
  /** Where to begin. */
  first: Finding | null;
  /** Problems on the servers as they run, and those of the design. */
  live: Finding[];
  design: Finding[];
  recommendations: Finding[];
  accepted: Finding[];
}

/** `findings` come in the order of their importance. */
export function healthParts({ findings }: Evaluation): HealthParts {
  const open = findings.filter((f) => f.status === 'open');
  const problems = open.filter((f) => f.severity !== 'info');
  const first = problems[0] ?? null;
  // It stands at the top, not a second time below.
  const rest = problems.filter((f) => f !== first);
  return {
    first,
    live: rest.filter((f) => f.live),
    design: rest.filter((f) => !f.live),
    recommendations: open.filter((f) => f.severity === 'info'),
    // Those to look at again first.
    accepted: [...reviewsOf(findings), ...findings.filter((f) => f.status === 'accepted' && !f.acceptance?.review)], // prettier-ignore
  };
}

/** Findings under what happens if they stay, in the order they come; critical ones by themselves. */
export function byConsequence(
  findings: readonly Finding[],
): { of: Consequence | 'critical'; findings: Finding[] }[] {
  const groups = new Map<Consequence | 'critical', Finding[]>();
  for (const f of findings) {
    const of = f.severity === 'critical' ? 'critical' : consequenceOf(f.ruleId);
    groups.set(of, [...(groups.get(of) ?? []), f]);
  }
  return [...groups].map(([of, list]) => ({ of, findings: list }));
}

const NAMED = 3;

/** Whom a finding is about, for its line: a few names, or the only one with what is said of it. */
export function namesOf(items: readonly FindingItem[]): string {
  const [only] = items;
  if (only && items.length === 1) return [only.name, only.note].filter(Boolean).join(' · ');
  const names = [...new Set(items.map((i) => i.name))];
  const left = names.length - NAMED;
  // One more name takes no more room than its count.
  return left > 1 ? `${names.slice(0, NAMED).join(', ')} +${left}` : names.join(', ');
}
