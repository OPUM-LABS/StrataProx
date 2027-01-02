// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { useSyncExternalStore } from 'react';
import { parseHash } from './routes.ts';

/** From a setting back to the page that led to it, at the place where somebody was. */
export interface WayBack {
  hash: string;
  /** How far the page was scrolled. */
  y: number;
  /** From a list with several things to do elsewhere: it holds on every page, not only in the design. */
  trip?: true;
}

let from: WayBack | null = null;
const listeners = new Set<() => void>();
const set = (next: WayBack | null) => {
  if (next === from) return;
  from = next;
  for (const l of listeners) l();
};

/** Called before a page of the design is opened to show one setting there. */
export function rememberWay(to: string): void {
  // The list comes first: from there, everything else is found again.
  if (from?.trip) return;
  const { hash } = window.location;
  // Within one page nobody is lost; a new project has nothing to go back to.
  if (hash === to || hash === '' || ['start', 'open'].includes(parseHash(hash).view)) return;
  set({ hash, y: window.scrollY });
}
/** Called before a list sends somebody to another page. */
export const rememberTrip = (): void =>
  set({ hash: window.location.hash, y: window.scrollY, trip: true });
export const forgetWay = (): void => set(null);

/** Back where it was. The page comes a moment later, and its data may take another one. */
export function goBackAgain(): void {
  if (!from) return;
  const { hash, y } = from;
  set(null);
  window.location.hash = hash;
  let tries = 0;
  const scroll = () => {
    window.scrollTo({ top: y });
    if (Math.abs(window.scrollY - y) > 2 && tries++ < 40) setTimeout(scroll, 25);
  };
  setTimeout(scroll, 0);
}

const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => void listeners.delete(l);
};
export const useWayBack = (): WayBack | null => useSyncExternalStore(subscribe, () => from);
