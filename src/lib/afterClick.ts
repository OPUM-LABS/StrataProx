import { flushSync } from 'react-dom';

let pressed: EventTarget | null = null;
if (typeof window !== 'undefined') {
  const end = () => window.setTimeout(() => (pressed = null), 0);
  window.addEventListener('pointerdown', (e) => (pressed = e.target), true);
  window.addEventListener('pointerup', end, true);
  window.addEventListener('pointercancel', end, true);
}

/**
 * A field is left by a click on something else: what it changes on the page can move that away
 * before the button is let go, and the click is lost. So it counts once the button is let go, right
 * before what was clicked on; at once with the keyboard, or for a click within `own`.
 */
export function afterClick(own: Element | null, run: () => void): void {
  if (!pressed || (pressed instanceof Node && own?.contains(pressed))) return run();
  let done = false;
  const once = () => {
    window.removeEventListener('click', once, true);
    if (done) return;
    done = true;
    // The page knows the new number before the click is told to anybody.
    flushSync(run);
  };
  window.addEventListener('click', once, true);
  // Let go somewhere else, there is no click.
  const late = () => window.setTimeout(once, 0);
  window.addEventListener('pointerup', late, { once: true, capture: true });
  window.addEventListener('pointercancel', late, { once: true, capture: true });
}
