import { useEffect, type RefObject } from 'react';
import { markFields, type FieldMark } from '../../lib/fieldMarks.ts';
import { updateSectionMarks } from '../../lib/sections.ts';
import { useEvaluation } from '../../engine/useEvaluation.ts';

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
    const marks = new Map<string, FieldMark>();
    for (const pair of key ? key.split('|') : []) {
      const [field, severity] = pair.split('=') as [string, FieldMark];
      if (marks.get(field) !== 'critical') marks.set(field, severity);
    }
    const apply = () => {
      markFields(el, marks);
      updateSectionMarks(el);
    };
    apply();
    // Added and removed nodes, and a field that is somewhere else now, as with several switches. The
    // attribute set here does not trigger it again.
    const observer = new MutationObserver(apply);
    observer.observe(el, {
      childList: true,
      subtree: true,
      attributeFilter: ['data-field'],
    });
    return () => observer.disconnect();
  }, [root, key]);
}
