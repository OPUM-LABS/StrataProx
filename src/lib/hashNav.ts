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
