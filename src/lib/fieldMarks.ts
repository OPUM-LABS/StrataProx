export type FieldMark = 'critical' | 'warning';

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
