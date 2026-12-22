/** Smooth, unless the system asks for less motion. */
export const scrollBehavior = (): ScrollBehavior =>
  window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth';

/** Scrolls to an element once what just changed, e.g. an unfolded section, has its height. */
export function scrollToElement(el: Element): void {
  setTimeout(() => {
    const pane = el.parentElement?.closest<HTMLElement>('[data-scroll-pane]');
    // Inside a part of the page that scrolls by itself, the page stays where it is,
    // unless that part is hardly in view.
    if (
      pane &&
      pane.scrollHeight > pane.clientHeight &&
      getComputedStyle(pane).overflowY === 'auto'
    ) {
      const top = el.getBoundingClientRect().top - pane.getBoundingClientRect().top;
      if (pane.getBoundingClientRect().top > window.innerHeight / 2)
        pane.parentElement?.scrollIntoView({ block: 'start', behavior: scrollBehavior() });
      pane.scrollTo({ top: pane.scrollTop + top - 12, behavior: scrollBehavior() });
    } else el.scrollIntoView({ block: 'start', behavior: scrollBehavior() });
  }, 0);
}

/** Goes to a part of a step guide (GuidePart), once it is drawn open. */
export function goToGuide(part: string): void {
  window.setTimeout(() => {
    const el = document.querySelector<HTMLElement>(`[data-guide="${CSS.escape(part)}"]`);
    if (el) scrollToElement(el);
  }, 50);
}
