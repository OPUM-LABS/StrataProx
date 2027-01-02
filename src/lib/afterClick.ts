// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { flushSync } from 'react-dom';

let pressed: EventTarget | null = null;
if (typeof window !== 'undefined') {
  const begin = (e: Event) => (pressed = e.target);
  const end = () => window.setTimeout(() => (pressed = null), 0);
  // On a phone the mouse events come after the finger is gone, and only then a field is left.
  for (const name of ['pointerdown', 'mousedown']) window.addEventListener(name, begin, true);
  for (const name of ['pointerup', 'pointercancel', 'mouseup']) window.addEventListener(name, end, true); // prettier-ignore
}

/**
 * A field is left by a click on something else: what it changes on the page can move that away
 * before the button is let go, and the click is lost. So it counts once the button is let go, when
 * the browser knows already what was clicked on, and before that hears of it: a tick set by the
 * click itself would be taken back by the page drawn anew. At once with the keyboard, or for a
 * click within `own`.
 */
export function afterClick(own: Element | null, run: () => void): void {
  if (!pressed || (pressed instanceof Node && own?.contains(pressed))) return run();
  let done = false;
  const once = () => {
    window.removeEventListener('mouseup', once, true);
    if (done) return;
    done = true;
    flushSync(run);
  };
  window.addEventListener('mouseup', once, true);
  // Let go somewhere else, or no mouse at all: then without waiting for more.
  const late = () => window.setTimeout(once, 0);
  window.addEventListener('pointerup', late, { once: true, capture: true });
  window.addEventListener('pointercancel', late, { once: true, capture: true });
}
