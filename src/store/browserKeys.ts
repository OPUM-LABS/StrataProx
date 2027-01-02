// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { STORAGE_PREFIX } from '../lib/appInfo.ts';

/**
 * Everything StrataProx keeps in a browser, and what becomes of it when somebody signs out: what says
 * something about a project or a person goes, what only says how the page looks stays. A new name has
 * to be entered here (tests/signOut.test.ts).
 */
const names = <T extends string>(list: readonly T[]) => list.map((n) => `${STORAGE_PREFIX}:${n}`);

/** The projects; these go through the library, which knows what is stored elsewhere. */
export const PROJECT_KEYS = names([
  'project',
  'project:backup',
  'projects',
  'opened',
  'sync',
  'waits',
  'clashes',
]);
/** Of the browser: names somebody entered, and marks that hold the names of servers. */
export const FORGET = names(['task-by', 'accepted-by', 'recorded-by', 'activity-hidden', 'activity-read']); // prettier-ignore
/** Of the tab: the way back, a cancelled change, a prepared one. */
export const FORGET_IN_TAB = names(['undo', 'cancelled-change', 'preparing', 'tab']);
/** How the page looks, what was downloaded, when somebody signed out, and names of events. */
export const STAYS = names(['theme', 'locale', 'disclaimer', 'topology-open', 'expert', 'deploy-mode', 'install-url', 'iso-fetched', 'activity-seen', 'session', 'folded', 'opened', 'guide', 'was-open', 'asked', 'signed-out', 'other-login', 'other-in']); // prettier-ignore

/** In the storage of a tab: it was somebody else's before it was loaded again. */
export const OTHER_IN_KEY = `${STORAGE_PREFIX}:other-in`;

/** In the storage of a tab: the project that was open at sign-out, only its number. */
export const WAS_OPEN_KEY = `${STORAGE_PREFIX}:was-open`;
