import { useEffect, type RefObject } from 'react';
import { updateSectionMarks } from '../../lib/sections.ts';
import { useEvaluation } from '../../engine/useEvaluation.ts';

type Mark = 'critical' | 'warning';

/**
 * Outlines the controls that open findings point at, red for critical and yellow for a
 * warning, so they stand out while scrolling through a step. Sets `data-finding` on the
 * `[data-field]` elements under `root`: those come from many components (fields, toggles,
 * panels, sections), and the step may show or hide them as settings change.
 */
export function useFieldMarks(root: RefObject<HTMLElement | null>): void {
  const { findings } = useEvaluation();
  const key = findings
    .filter((f) => f.status === 'open' && f.field && f.severity !== 'info')
    .map((f) => `${f.field}=${f.severity}`)
    .join('|');

  useEffect(() => {
    const el = root.current;
    if (!el) return;
    const marks = new Map<string, Mark>();
    for (const pair of key ? key.split('|') : []) {
      const [field, severity] = pair.split('=') as [string, Mark];
      if (marks.get(field) !== 'critical') marks.set(field, severity);
    }
    const apply = () => {
      for (const node of el.querySelectorAll<HTMLElement>('[data-field]')) {
        const field = node.dataset.field ?? '';
        // A section and its control can share the field: outline only the innermost.
        const inner = node.querySelector(`[data-field="${CSS.escape(field)}"]`) !== null;
        const mark = inner ? undefined : marks.get(field);
        if (mark) {
          if (node.dataset.finding !== mark) node.dataset.finding = mark;
        } else if (node.dataset.finding) delete node.dataset.finding;
      }
      updateSectionMarks(el);
    };
    apply();
    // Only added and removed nodes: the attributes set here do not trigger it again.
    const observer = new MutationObserver(apply);
    observer.observe(el, { childList: true, subtree: true });
    return () => observer.disconnect();
  }, [root, key]);
}
