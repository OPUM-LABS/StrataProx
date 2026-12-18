import { toHash, type WizardStep } from './hashNav.ts';

/**
 * Navigates to a wizard step and highlights the control marked with `data-field`.
 * Polls briefly because the step renders after the hash change (timers, not animation
 * frames, so it also works in background tabs).
 */
export function goToField(step: WizardStep, field?: string): void {
  const hash = toHash({ view: 'wizard', step });
  if (window.location.hash !== hash) window.location.hash = hash;
  if (!field) {
    window.scrollTo({ top: 0, behavior: 'smooth' });
    return;
  }
  let attempts = 0;
  const tryFocus = () => {
    const el = document.querySelector<HTMLElement>(`[data-field="${CSS.escape(field)}"]`);
    if (!el) {
      if (attempts++ < 40) setTimeout(tryFocus, 25);
      return;
    }
    // Open every fold around the field (e.g. a section inside "Advanced").
    for (let d = el.closest('details'); d; d = d.parentElement?.closest('details') ?? null) {
      d.open = true;
    }
    el.scrollIntoView({ behavior: 'smooth', block: 'center' });
    el.classList.remove('field-flash');
    void el.offsetWidth; // restart the animation
    el.classList.add('field-flash');
    el.querySelector<HTMLElement>('input:not([type=hidden]), button, select, textarea')?.focus({
      preventScroll: true,
    });
  };
  setTimeout(tryFocus, 0);
}
