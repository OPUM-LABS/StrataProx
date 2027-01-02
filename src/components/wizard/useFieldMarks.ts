// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { useEffect, type RefObject } from 'react';
import { framedFindings, markFields, type FieldMark } from '../../lib/fieldMarks.ts';
import { updateSectionMarks } from '../../lib/sections.ts';
import { useEvaluation } from '../../engine/useEvaluation.ts';
import { useOpenItems } from './useOpenItems.ts';

/**
 * Outlines the controls that open findings point at, red for critical and yellow for a
 * warning, so they stand out while scrolling through a step. Sets `data-finding` on the
 * `[data-field]` elements under `root`: those come from many components (fields, toggles,
 * panels, sections), and the step may show or hide them as settings change.
 */
export function useFieldMarks(root: RefObject<HTMLElement | null>): void {
  const { findings } = useEvaluation();
  const items = useOpenItems();
  const key = [
    ...items.flatMap((i) => (i.kind === 'finding' ? [] : [`${i.field}=question`])),
    // What is wrong with a setting weighs more than a question about it.
    ...[...framedFindings(findings)].map(([field, list]) => `${field}=${list[0]!.severity}`),
  ].join('|');

  useEffect(() => {
    const el = root.current;
    if (!el) return;
    const marks = new Map<string, FieldMark>();
    for (const pair of key ? key.split('|') : []) {
      const [field, severity] = pair.split('=') as [string, FieldMark];
      marks.set(field, severity);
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
