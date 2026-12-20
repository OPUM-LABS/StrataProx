import { useCallback, useSyncExternalStore } from 'react';
import { parseHash, toHash, type Route } from './routes.ts';

export * from './routes.ts';

function subscribe(onChange: () => void) {
  window.addEventListener('hashchange', onChange);
  return () => window.removeEventListener('hashchange', onChange);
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
  return [parseHash(hash), navigate];
}
