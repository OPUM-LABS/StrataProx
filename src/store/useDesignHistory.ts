import { useSyncExternalStore } from 'react';
import { parseHash } from '../lib/routes.ts';
import { createDesignHistory } from './designHistory.ts';
import { projectStore } from './projectStore.ts';

/** The history of the open project, from when the page was loaded. */
export const designHistory = createDesignHistory(projectStore, () => {
  const route = parseHash(window.location.hash);
  return route.view === 'wizard' ? route.step : route.view === 'health' ? 'health' : null;
});

export const useDesignHistory = () =>
  useSyncExternalStore(designHistory.subscribe, designHistory.view);
