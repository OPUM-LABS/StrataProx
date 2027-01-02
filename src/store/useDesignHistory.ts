// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { useSyncExternalStore } from 'react';
import { STORAGE_PREFIX } from '../lib/appInfo.ts';
import { SIGNED_OUT } from '../lib/service.ts';
import { parseHash } from '../lib/routes.ts';
import { foldsOf } from '../lib/sections.ts';
import { createDesignHistory, type DesignPage } from './designHistory.ts';
import { projectLibrary } from './projectLibrary.ts';
import { projectStore } from './projectStore.ts';

const KEPT = `${STORAGE_PREFIX}:undo`;

let elsewhere: DesignPage | null = null;
/** An edit of the design made on another page, such as an answer on the order list: it goes into the history too. */
export function asDesignEdit(page: DesignPage, edit: () => void): void {
  elsewhere = page;
  try {
    edit();
  } finally {
    elsewhere = null;
  }
}

/** The history of the open project in this tab; it outlives loading the page again. */
export const designHistory = createDesignHistory(
  projectStore,
  () => {
    if (elsewhere) return elsewhere;
    const route = parseHash(window.location.hash);
    return route.view === 'wizard' ? route.step : route.view === 'health' ? 'health' : null;
  },
  undefined,
  {
    read: () => sessionStorage.getItem(KEPT),
    write: (text) => {
      try {
        if (text === null) sessionStorage.removeItem(KEPT);
        else sessionStorage.setItem(KEPT, text);
      } catch {
        // Full or blocked: the way back ends with the page then.
      }
    },
  },
  // Where it is stored: that changes before the next project is shown, the list only afterwards.
  () => projectStore.place.key ?? '',
);
let open = projectLibrary().getIndex().activeId;
foldsOf(open);
projectLibrary().subscribe(() => {
  const { activeId } = projectLibrary().getIndex();
  if (activeId === open) return;
  open = activeId;
  foldsOf(open);
  designHistory.opened();
});
// Not on every edit: a phone hides the page before it throws it away, too.
window.addEventListener('pagehide', designHistory.keep);

// Whoever signs in next in this tab must not find it.
window.addEventListener(SIGNED_OUT, designHistory.forget);

export const useDesignHistory = () =>
  useSyncExternalStore(designHistory.subscribe, designHistory.view);
