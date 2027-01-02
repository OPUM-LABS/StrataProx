// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { scrollBehavior } from './scroll.ts';
import { atOnce } from './foldMotion.ts';
import { rememberWay } from './wayBack.ts';
import { openSectionOf } from './sections.ts';
import { stepOfField } from './designSteps.ts';
import { toHash, type WizardStep } from './hashNav.ts';

/** “Go to setting”: shows it, and keeps the way back to the page that led there. */
export function goToField(
  step: WizardStep,
  field?: string,
  via: readonly string[] = [],
  /** The number of the server whose ports it is about. */
  server?: number,
): void {
  rememberWay(hashOf(step, field));
  showField(step, field, via, server);
}

/** What only matters to a move stands on the page of the move. */
const hashOf = (step: WizardStep, field?: string) =>
  field && /^migration\.(?!source$)/.test(field)
    ? toHash({ view: 'moves' })
    : toHash({ view: 'wizard', step: stepOfField(step, field) });

/**
 * Navigates to a wizard step and highlights the control marked with `data-field`.
 * Polls briefly because the step renders after the hash change (timers, not animation
 * frames, so it also works in background tabs).
 */
export function showField(
  step: WizardStep,
  field?: string,
  /** Shown instead while the field is not there: the choice it depends on. */
  via: readonly string[] = [],
  server?: number,
): void {
  goToElement(hashOf(step, field), [
    ...(server ? [`[data-servers~="${server}"]`] : []),
    ...(field ? [field, ...via].map((f) => `[data-field="${CSS.escape(f)}"]`) : []),
  ]);
}

/**
 * Opens a page and highlights the first of the elements it has. The later ones are only taken
 * once the page had time to render.
 */
export function goToElement(
  hash: string,
  selectors: readonly string[],
  /** Also opens the first fold in it, for something that is only to be read. */
  unfold = false,
): void {
  if (window.location.hash !== hash) window.location.hash = hash;
  if (selectors.length === 0) {
    window.scrollTo({ top: 0, behavior: scrollBehavior() });
    return;
  }
  let attempts = 0;
  // A page with much on it takes a moment, more so on a busy computer. Whoever goes on is left alone.
  const until = Date.now() + 5000;
  const target = window.location.hash;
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
      if (Date.now() < until && window.location.hash === target)
        setTimeout(tryFocus, attempts++ < 40 ? 25 : 100);
      return;
    }
    // Open every fold around the field: its section (shown on the next render), then details.
    if (openSectionOf(el)) {
      setTimeout(tryFocus, 0);
      return;
    }
    // Of two views of the same, the one that is not shown has a button that shows it.
    const view = el.closest<HTMLElement>('[data-opened-by][hidden]');
    const opens = view && document.getElementById(view.dataset.openedBy!);
    if (opens) {
      atOnce(() => opens.click());
      setTimeout(tryFocus, 0);
      return;
    }
    for (let d = el.closest('details'); d; d = d.parentElement?.closest('details') ?? null) {
      d.open = true;
    }
    const inner = unfold && el.querySelector('details');
    if (inner) inner.open = true;
    // A part of a list (ui/GuidePart.tsx) is folded by its button.
    if (unfold && el.dataset.guide)
      el.querySelector<HTMLElement>(':scope > h3 > button[aria-expanded="false"]')?.click();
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
