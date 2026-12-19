import { scrollBehavior } from './scroll.ts';
import { openSectionOf } from './sections.ts';
import { toHash, type WizardStep } from './hashNav.ts';

/**
 * Navigates to a wizard step and highlights the control marked with `data-field`.
 * Polls briefly because the step renders after the hash change (timers, not animation
 * frames, so it also works in background tabs).
 */
/** Questions that open the Servers step for existing servers: the server count and the mode. */
const SERVER_COUNT_FIELDS = new Set([
  'cluster.deployment',
  'cluster.nodeCount',
  'cluster.qdevice',
  'cluster.qdeviceDualUplink',
  'meta.mode',
]);

/** The step that shows `field`: the server count moves to the Servers step for existing servers. */
export function stepOfField(
  step: WizardStep,
  field: string | undefined,
  mode: 'new' | 'existing',
): WizardStep {
  return mode === 'existing' && field && SERVER_COUNT_FIELDS.has(field) ? 'servers' : step;
}

export function goToField(
  step: WizardStep,
  field?: string,
  mode: 'new' | 'existing' = 'new',
  /** Shown instead while the field is not there: the choice it depends on. */
  via: readonly string[] = [],
): void {
  goToElement(
    toHash({ view: 'wizard', step: stepOfField(step, field, mode) }),
    field ? [field, ...via].map((f) => `[data-field="${CSS.escape(f)}"]`) : [],
  );
}

/**
 * Opens a page and highlights the first of the elements it has. The later ones are only taken
 * once the page had time to render.
 */
export function goToElement(hash: string, selectors: readonly string[]): void {
  if (window.location.hash !== hash) window.location.hash = hash;
  if (selectors.length === 0) {
    window.scrollTo({ top: 0, behavior: scrollBehavior() });
    return;
  }
  let attempts = 0;
  const tryFocus = () => {
    // A section and its control can share the field: take the innermost, which carries the
    // finding's outline.
    const innermost = (selector: string) =>
      [...document.querySelectorAll<HTMLElement>(selector)].find(
        (e) => e.querySelector(selector) === null,
      );
    const el =
      innermost(selectors[0]!) ??
      (attempts >= 12 ? selectors.map(innermost).find((e) => e !== undefined) : undefined);
    if (!el) {
      if (attempts++ < 40) setTimeout(tryFocus, 25);
      return;
    }
    // Open every fold around the field: its section (shown on the next render), then details.
    if (openSectionOf(el)) {
      setTimeout(tryFocus, 0);
      return;
    }
    for (let d = el.closest('details'); d; d = d.parentElement?.closest('details') ?? null) {
      d.open = true;
    }
    // What is taller than the window starts at its top, like a section.
    const tall = el.hasAttribute('data-section') || el.offsetHeight > window.innerHeight * 0.7;
    el.scrollIntoView({ behavior: scrollBehavior(), block: tall ? 'start' : 'center' });
    el.classList.remove('field-flash');
    void el.offsetWidth; // restart the animation
    el.classList.add('field-flash');
    el.addEventListener('animationend', () => el.classList.remove('field-flash'), { once: true });
    // In a section's body, not the header button that folds it.
    (el.querySelector('[data-section-body]') ?? el)
      .querySelector<HTMLElement>('input:not([type=hidden]), button, select, textarea')
      ?.focus({ preventScroll: true });
  };
  setTimeout(tryFocus, 0);
}
