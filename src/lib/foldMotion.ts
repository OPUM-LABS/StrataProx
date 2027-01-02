// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

/**
 * What folds open or closed does so in a moment, not at once: the eye can follow it, and the line
 * somebody clicked stays where it is, also when another part above it closes by that. With less
 * motion asked for, everything is there at once as before.
 */

const calm = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;
/** Longer for more, within reason. */
const timeFor = (px: number) => Math.min(400, 220 + px / 6);
const EASE = 'cubic-bezier(0.4, 0, 0.2, 1)';

let still = 0;
/** What opens by this is there at once: a link that goes to a setting has to find its place. */
export function atOnce(change: () => void): void {
  still = Date.now() + 80;
  change();
}

const running = new WeakMap<HTMLElement, Animation>();

function run(el: HTMLElement, from: Keyframe, to: Keyframe, px: number, done: () => void): void {
  running.get(el)?.cancel();
  const animation = el.animate(
    [
      { overflow: 'clip', ...from },
      { overflow: 'clip', ...to },
    ],
    // Held at its end: without it, a part that closes stands there open for one more picture.
    { duration: timeFor(px), easing: EASE, fill: 'forwards' },
  );
  running.set(el, animation);
  const end = () => {
    if (running.get(el) !== animation) return;
    running.delete(el);
    done();
    animation.cancel();
  };
  animation.onfinish = end;
  // A window that is not to be seen draws nothing, and tells no end either.
  window.setTimeout(end, timeFor(px) + 80);
}

/** Folds a part that is in the page open or closed; `done` once it is, and has to hide it at once. */
export function fold(el: HTMLElement, open: boolean, done: () => void): void {
  if (calm() || Date.now() < still || typeof el.animate !== 'function') return done();
  // From where it is, also halfway through the other way.
  const now = running.has(el) ? el.getBoundingClientRect().height : open ? 0 : el.offsetHeight;
  const opacity = running.has(el) ? Number(getComputedStyle(el).opacity) : open ? 0 : 1;
  running.get(el)?.cancel();
  const full = el.offsetHeight;
  // The space between it and what stands above comes with it, too.
  const gap = parseFloat(getComputedStyle(el.parentElement!).rowGap) || 0;
  const closed = { height: '0px', opacity: 0, marginTop: `${-gap}px`, paddingBlock: '0px' };
  const there = { height: `${full}px`, opacity: 1 };
  if (open) run(el, now > 0 ? { height: `${now}px`, opacity } : closed, there, full - now, done);
  else run(el, { height: `${now}px`, opacity }, closed, now, done);
}

/** The part of the page that scrolls around an element. */
export function scrollerOf(el: Element): Element | Window {
  for (let p = el.parentElement; p && p !== document.body; p = p.parentElement)
    if (/auto|scroll/.test(getComputedStyle(p).overflowY) && p.scrollHeight > p.clientHeight + 1)
      return p;
  return window;
}

const sticks = (el: Element): boolean => {
  for (let p: Element | null = el, n = 0; p && n < 4; p = p.parentElement, n++)
    if (getComputedStyle(p).position === 'sticky') return true;
  return false;
};

/** So much of what has just been opened is to be seen, unless there is less of it. */
const SHOWN_PX = 180;
/** A line at the lower edge opens below the window: then the page goes up by what is missing. */
function reveal(el: Element, scroller: Element | Window): void {
  const body = document.getElementById(el.getAttribute('aria-controls') ?? '') ?? el.closest('details, li, section') ?? el.parentElement; // prettier-ignore
  const wants = Math.min(body?.getBoundingClientRect().bottom ?? 0, el.getBoundingClientRect().bottom + SHOWN_PX); // prettier-ignore
  const missing = wants - window.innerHeight + 8;
  if (missing > 0) scroller.scrollBy({ top: missing, behavior: calm() ? 'instant' : 'smooth' });
}

/** Keeps an element at its place in the window while things around it fold. */
function hold(el: Element, opens = false): void {
  const top = el.getBoundingClientRect().top;
  const scroller = scrollerOf(el);
  /** From the first picture on: before it, the page may take a moment to draw what opens. */
  let until = 0;
  const own = new AbortController();
  for (const by of ['wheel', 'touchmove', 'keydown', 'pointerdown'] as const)
    window.addEventListener(by, () => own.abort(), { signal: own.signal, passive: true });
  const step = () => {
    if (own.signal.aborted || !el.isConnected) return;
    until ||= Date.now() + 460;
    const off = el.getBoundingClientRect().top - top;
    if (Math.abs(off) > 0.5) scroller.scrollBy({ top: off, behavior: 'instant' });
    if (Date.now() < until) return void requestAnimationFrame(step);
    own.abort();
    if (opens) reveal(el, scroller);
  };
  requestAnimationFrame(step);
}

/** `<details>`: the browser opens them at once, so the click is taken over. */
function foldDetails(details: HTMLDetailsElement, summary: HTMLElement): void {
  const box = getComputedStyle(details);
  const closed = summary.getBoundingClientRect().bottom - details.getBoundingClientRect().top + parseFloat(box.paddingBottom) + parseFloat(box.borderBottomWidth); // prettier-ignore
  const now = details.getBoundingClientRect().height;
  const closing = details.dataset.folding === '';
  const height = (px: number) => ({ height: `${px}px` });
  if (details.open && !closing) {
    details.dataset.folding = '';
    run(details, height(now), height(closed), now - closed, () => {
      delete details.dataset.folding;
      details.open = false;
    });
    return;
  }
  delete details.dataset.folding;
  running.get(details)?.cancel();
  details.open = true;
  const full = details.getBoundingClientRect().height;
  run(details, height(now), height(full), full - now, () => undefined);
}

/** Once, when the app starts. */
export function startFoldMotion(): void {
  document.addEventListener(
    'click',
    (e) => {
      if (!e.isTrusted || e.defaultPrevented || !(e.target instanceof Element)) return;
      const summary = e.target.closest<HTMLElement>('summary');
      const details = summary?.parentElement;
      // A link or button in the line has a job of its own.
      const other = e.target.closest('a, button, input, select, textarea, label');
      if (summary && details instanceof HTMLDetailsElement && !(other && summary.contains(other))) {
        if (!sticks(summary)) hold(summary, !details.open);
        // With less motion asked for the browser opens it at once; the line stays all the same.
        if (calm()) return;
        e.preventDefault();
        foldDetails(details, summary);
        return;
      }
      const button = e.target.closest('[aria-expanded]:not([aria-haspopup])');
      if (button && !sticks(button)) hold(button, button.getAttribute('aria-expanded') === 'false');
    },
    true,
  );
}
