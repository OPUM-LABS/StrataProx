/** Smooth, unless the system asks for less motion. */
export const scrollBehavior = (): ScrollBehavior =>
  window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth';

/** Scrolls to an element once what just changed, e.g. an unfolded section, has its height. */
export function scrollToElement(el: Element): void {
  setTimeout(() => el.scrollIntoView({ block: 'start', behavior: scrollBehavior() }), 0);
}
