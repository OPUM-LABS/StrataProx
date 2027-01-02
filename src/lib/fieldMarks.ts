// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { isOpenWarning } from '../engine/designCheck.ts';
import type { Finding } from '../engine/rulesEngine.ts';
import type { WizardStep } from './routes.ts';

/** `question`: nobody has answered it yet, and nothing is wrong. */
export type FieldMark = 'critical' | 'warning' | 'question';

/** Whether something concerns this step: its own setting, or one that is entered there as well. */
export const isAbout = (f: Pick<Finding, 'step' | 'also'>, step: WizardStep): boolean =>
  f.step === step || (f.also ?? []).some((x) => x.step === step);

/** What the frame of each field is about, the worst first. */
export function framedFindings(findings: readonly Finding[]): Map<string, Finding[]> {
  const out = new Map<string, Finding[]>();
  for (const f of findings)
    if (isOpenWarning(f))
      for (const field of new Set([f.field, ...(f.also ?? []).map((x) => x.field)]))
        if (field) out.set(field, [...(out.get(field) ?? []), f]);
  for (const list of out.values())
    list.sort((a, b) => Number(b.severity === 'critical') - Number(a.severity === 'critical'));
  return out;
}

/**
 * Sets `data-finding` on the elements under `root` that are the place of a field with a finding, and
 * takes it from all others: also from one that is the place of a field no more, as a switch that was
 * marked only while something was wrong with it.
 */
export function markFields(root: ParentNode, marks: ReadonlyMap<string, FieldMark>): void {
  for (const node of root.querySelectorAll<HTMLElement>('[data-field], [data-finding]')) {
    const field = node.dataset.field;
    const mark = field ? marks.get(field) : undefined;
    // A section and its control can share the field: outline only the innermost.
    const inner = mark && node.querySelector(`[data-field="${CSS.escape(field!)}"]`) !== null;
    if (mark && !inner) {
      if (node.dataset.finding !== mark) node.dataset.finding = mark;
    } else if (node.dataset.finding) delete node.dataset.finding;
  }
}
