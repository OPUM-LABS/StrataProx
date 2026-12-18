import { useEffect, useRef } from 'react';

/**
 * Keeps the `[aria-current]` item of a horizontally scrolling list in view (step rails on
 * small screens). Only the list scrolls, never the page; a vertical list is left alone.
 */
export function useScrollCurrentIntoView<T extends HTMLElement>(current: unknown) {
  const ref = useRef<T>(null);
  useEffect(() => {
    const list = ref.current;
    if (!list || list.scrollWidth <= list.clientWidth) return;
    const item = list.querySelector<HTMLElement>('[aria-current]')?.closest('li');
    if (!item) return;
    const left =
      item.getBoundingClientRect().left - list.getBoundingClientRect().left + list.scrollLeft;
    const right = left + item.offsetWidth;
    if (left < list.scrollLeft) list.scrollLeft = left;
    else if (right > list.scrollLeft + list.clientWidth) list.scrollLeft = right - list.clientWidth;
  }, [current]);
  return ref;
}
