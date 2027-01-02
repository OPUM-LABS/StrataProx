// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { useEffect, useRef } from 'react';

/** Moves the list so far that its current item is whole. */
function showCurrent(list: HTMLElement) {
  if (list.scrollWidth <= list.clientWidth) return;
  const item = list.querySelector<HTMLElement>('[aria-current]')?.closest('li');
  if (!item) return;
  const left =
    item.getBoundingClientRect().left - list.getBoundingClientRect().left + list.scrollLeft;
  const right = left + item.offsetWidth;
  if (left < list.scrollLeft) list.scrollLeft = left;
  else if (right > list.scrollLeft + list.clientWidth) list.scrollLeft = right - list.clientWidth;
}

/**
 * Keeps the `[aria-current]` item of a horizontally scrolling list in view (step rails on
 * small screens). Only the list scrolls, never the page; a vertical list is left alone.
 */
export function useScrollCurrentIntoView<T extends HTMLElement>(current: unknown) {
  const ref = useRef<T>(null);
  useEffect(() => {
    if (ref.current) showCurrent(ref.current);
  }, [current]);
  // Where it goes on to the right, its edge fades (`goesOn` in the classes).
  useEffect(() => {
    const list = ref.current;
    if (!list) return;
    const look = () =>
      list.toggleAttribute('data-more', list.scrollWidth - list.clientWidth - list.scrollLeft > 4);
    const observer = new ResizeObserver(() => {
      // Turned round, or a window that got narrower.
      showCurrent(list);
      look();
    });
    observer.observe(list);
    list.addEventListener('scroll', look, { passive: true });
    return () => {
      observer.disconnect();
      list.removeEventListener('scroll', look);
    };
  }, []);
  return ref;
}

/** For a list of the hook above: its right edge fades while there is more. */
export const goesOn =
  'data-more:[mask-image:linear-gradient(to_right,black_calc(100%-3rem),transparent)]';
