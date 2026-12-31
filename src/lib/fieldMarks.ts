import type { Finding } from '../engine/rulesEngine.ts';

export type FieldMark = 'critical' | 'warning';

/** What the frame of each field is about, the worst first. */
export function framedFindings(findings: readonly Finding[]): Map<string, Finding[]> {
  const out = new Map<string, Finding[]>();
  for (const f of findings)
    if (f.status === 'open' && f.field && f.severity !== 'info')
      out.set(f.field, [...(out.get(f.field) ?? []), f]);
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
