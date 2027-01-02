// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { scrollBehavior } from './scroll.ts';

/**
 * From a framed setting to its warning in the list beside the page: the other way round of
 * `focusField.ts`. The lines are found by the finding they are about.
 */

/** The lines of these findings that can be seen; on a phone the list is not there. */
const linesOf = (ids: readonly string[]): HTMLElement[] =>
  ids.flatMap((id) =>
    [
      ...document.querySelectorAll<HTMLElement>(`aside [data-finding-line="${CSS.escape(id)}"]`),
    ].filter((el) => el.offsetParent !== null),
  );

/** Opens them and lights them up. Whether there is one to be seen. */
export function showFindings(ids: readonly string[]): boolean {
  const lines = linesOf(ids);
  for (const [i, line] of lines.entries()) {
    const details = line.querySelector('details');
    if (details) details.open = true;
    if (i === 0) {
      line.scrollIntoView({ behavior: scrollBehavior(), block: 'nearest' });
      line.querySelector('summary')?.focus({ preventScroll: true });
    }
    line.classList.remove('finding-flash');
    void line.offsetWidth; // restart the animation
    line.classList.add('finding-flash');
    line.addEventListener('animationend', () => line.classList.remove('finding-flash'), {
      once: true,
    });
  }
  return lines.length > 0;
}

/** Marks them for as long as the pointer is on their setting; none = takes the marks away. */
export function pointAtFindings(ids: readonly string[]): void {
  const lines = new Set(linesOf(ids));
  for (const el of document.querySelectorAll<HTMLElement>('[data-finding-line][data-about]'))
    if (!lines.has(el)) delete el.dataset.about;
  for (const el of lines) el.dataset.about = '';
}
