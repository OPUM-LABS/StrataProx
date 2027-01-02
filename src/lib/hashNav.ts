// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { useCallback, useEffect, useSyncExternalStore } from 'react';
import { parseHash, toHash, type Route } from './routes.ts';

export * from './routes.ts';

function subscribe(onChange: () => void) {
  window.addEventListener('hashchange', onChange);
  return () => window.removeEventListener('hashchange', onChange);
}

/** Shows another page in the place of this one: “Back” does not come here again. */
export function replaceRoute(route: Route): void {
  window.history.replaceState(null, '', toHash(route));
  window.dispatchEvent(new HashChangeEvent('hashchange'));
}

/**
 * A link to another page shows it from its top, as every website does. “Back” is left to the
 * browser, which knows where one was; a jump to a part of a page goes there by itself.
 */
export function startPagesAtTop(): void {
  document.addEventListener('click', (e) => {
    const link = (e.target as Element).closest?.('a[href^="#/"]');
    if (!link || e.defaultPrevented || e.button !== 0) return;
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    if (link.getAttribute('href') === window.location.hash) return;
    window.addEventListener('hashchange', () => window.scrollTo({ top: 0, behavior: 'instant' }), {
      once: true,
    });
  });
}

/** Opens another page from a button, from its top. */
export function openPage(route: Route): void {
  window.location.hash = toHash(route);
  window.scrollTo({ top: 0, behavior: 'instant' });
}

/** The page before this one, so that a way back leads where one was. */
let before = '';
if (typeof window !== 'undefined')
  window.addEventListener('hashchange', (e) => {
    before = e.oldURL.includes('#') ? e.oldURL.slice(e.oldURL.indexOf('#')) : '';
  });
export const cameFrom = (): Route => parseHash(before);

const getHash = () => window.location.hash;

export function useRoute(): [Route, (route: Route) => void] {
  const hash = useSyncExternalStore(subscribe, getHash, () => '');
  const navigate = useCallback((route: Route) => {
    const next = toHash(route);
    if (window.location.hash !== next) {
      window.location.hash = next;
      window.scrollTo({ top: 0 });
    }
  }, []);
  // An old link shows its new address.
  useEffect(() => {
    if (!hash.startsWith('#/wizard')) return;
    replaceRoute(parseHash(hash));
  }, [hash]);
  return [parseHash(hash), navigate];
}
