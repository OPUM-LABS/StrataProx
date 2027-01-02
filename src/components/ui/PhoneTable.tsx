// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { useLayoutEffect, useRef, type HTMLAttributes, type ReactNode } from 'react';

/** What can be seen of a cell, without the words for screen readers. */
const shown = (cell: Element): string => {
  const all = cell.textContent ?? '';
  return [...cell.querySelectorAll('.sr-only')]
    .reduce((text, x) => text.replace(x.textContent ?? '', ''), all)
    .trim();
};

/**
 * A table that is one on a wide screen. On a phone each row is a block with every fact under its
 * heading (`.phone-table` in index.css), so that nothing stands outside the screen. The headings
 * are copied to the cells here; as blocks have no roles of a table any more, they get them back.
 */
export function PhoneTable({
  children,
  className = '',
  ...rest
}: { children: ReactNode; className?: string } & HTMLAttributes<HTMLDivElement>) {
  const box = useRef<HTMLDivElement>(null);
  // After every render: rows come and go.
  useLayoutEffect(() => {
    const table = box.current?.querySelector('table');
    if (!table) return;
    // Every cell of the head, as the corner of a table is often an empty one of its own kind.
    const heads = [...table.querySelectorAll('thead tr:last-child > *')].map(shown);
    table.setAttribute('role', 'table');
    for (const part of table.querySelectorAll('thead, tbody'))
      part.setAttribute('role', 'rowgroup');
    for (const row of table.querySelectorAll('tr')) row.setAttribute('role', 'row');
    for (const h of table.querySelectorAll('thead th')) h.setAttribute('role', 'columnheader');
    for (const row of table.querySelectorAll('tbody tr'))
      [...row.children].forEach((cell, i) => {
        cell.setAttribute('role', cell.tagName === 'TH' ? 'rowheader' : 'cell');
        // The first one is what the row is about.
        const head = i === 0 || (cell as HTMLTableCellElement).colSpan > 1 ? '' : (heads[i] ?? '');
        if (cell.getAttribute('data-label') !== head) cell.setAttribute('data-label', head);
        cell.toggleAttribute('data-none', i > 0 && shown(cell) === '–');
      });
  });
  return (
    <div ref={box} className={`phone-table relative overflow-x-auto ${className}`} {...rest}>
      {children}
    </div>
  );
}
