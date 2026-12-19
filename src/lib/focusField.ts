import { scrollBehavior } from './scroll.ts';
import { openSectionOf } from './sections.ts';
import { toHash, type WizardStep } from './hashNav.ts';

/**
 * Navigates to a wizard step and highlights the control marked with `data-field`.
 * Polls briefly because the step renders after the hash change (timers, not animation
 * frames, so it also works in background tabs).
 */
/** Fields of the server count question, which opens the Servers step for existing servers. */
const SERVER_COUNT_FIELDS = new Set(['cluster.deployment', 'cluster.nodeCount', 'cluster.qdevice']);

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
): void {
  const hash = toHash({ view: 'wizard', step: stepOfField(step, field, mode) });
  if (window.location.hash !== hash) window.location.hash = hash;
  if (!field) {
    window.scrollTo({ top: 0, behavior: scrollBehavior() });
    return;
  }
  let attempts = 0;
  const tryFocus = () => {
    // A section and its control can share the field: take the innermost, which carries the
    // finding's outline.
    const selector = `[data-field="${CSS.escape(field)}"]`;
    const el = [...document.querySelectorAll<HTMLElement>(selector)].find(
      (e) => e.querySelector(selector) === null,
    );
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
    el.scrollIntoView({ behavior: scrollBehavior(), block: 'center' });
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
