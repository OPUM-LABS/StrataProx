// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { useSyncExternalStore } from 'react';
import { currentLocale, MESSAGES } from '../i18n/index.ts';
import { forgetNetworks } from '../lib/guideChoices.ts';
import { logout, me, onSignedOutElsewhere, SIGNED_OUT, tellTabs, toLogin } from '../lib/service.ts';
import { FORGET, FORGET_IN_TAB, OTHER_IN_KEY, WAS_OPEN_KEY } from './browserKeys.ts';
import { TAB_KEY } from './place.ts';
import { BACKUP_KEY } from './projectStore.ts';
import { SYNC_KEY } from './projectSync.ts';
import { serviceProjects } from './serviceProjects.ts';

/**
 * Signing out takes the projects out of this browser, as the next person at it may be somebody else.
 * Only what StrataProx has for sure goes: whatever it lacks is named first, and stays.
 */

/** So long it may take to send the last changes; then they count as not sent. */
const PATIENCE_MS = 15_000;
/** So long the other tabs have to stop writing. */
const TABS_MS = 200;

let busy = false;
const listeners = new Set<() => void>();
const say = (next: boolean) => {
  busy = next;
  listeners.forEach((l) => l());
};
const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => void listeners.delete(l);
};
/** True while the last changes are sent. */
export const useSigningOut = (): boolean => useSyncExternalStore(subscribe, () => busy);

const wait = (ms: number) => new Promise<null>((done) => window.setTimeout(() => done(null), ms));

/** What this tab alone keeps, and the page itself: nothing of it is written again. */
function leaveTab(): void {
  serviceProjects()?.close();
  window.dispatchEvent(new Event(SIGNED_OUT));
  try {
    const open = sessionStorage.getItem(TAB_KEY);
    for (const key of FORGET_IN_TAB) sessionStorage.removeItem(key);
    // Only its number: whoever signs in again goes on where they were.
    if (open) sessionStorage.setItem(WAS_OPEN_KEY, open);
  } catch {
    // Storage blocked: then there is nothing in it either.
  }
}

export async function signOut(): Promise<void> {
  if (busy) return;
  say(true);
  try {
    // What stands in a field counts once the field is left.
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
    const sync = serviceProjects();
    const leaving = sync ? await Promise.race([sync.leaving(), wait(PATIENCE_MS)]) : null;
    const t = MESSAGES[currentLocale()].service.leaving;
    const stays = [...(leaving?.stays() ?? []), ...(leaving?.lost() ?? []).map(t.lost)];
    const stay = !leaving?.reached || (stays.length > 0 && !window.confirm(t.stays(stays)));
    // Also where the login was over already, such as after a restart: whoever signs out means it.
    if (stay || !(await logout())) {
      if (!stay || !leaving?.reached) window.alert(t.noAnswer);
      return say(false);
    }
    tellTabs();
    await wait(TABS_MS);
    if (leaving.forget().length === 0) localStorage.removeItem(BACKUP_KEY);
    leaveTab();
    for (const key of FORGET) localStorage.removeItem(key);
    forgetNetworks();
  } catch {
    // Storage blocked: the login ends all the same.
  }
  toLogin();
}

/** Signed out in another tab of this browser: this one has to let go as well. */
onSignedOutElsewhere((other) => {
  leaveTab();
  if (other) void afterTheOther();
  else toLogin();
});

/**
 * Somebody else has signed in next door: nothing of this page is theirs. It is loaded again once the
 * copies are out of the browser; any sooner it would see them go, and say that they were deleted.
 */
async function afterTheOther(): Promise<void> {
  document.documentElement.style.visibility = 'hidden';
  const whose = () => {
    try {
      return (JSON.parse(String(localStorage.getItem(SYNC_KEY))) as { user?: string } | null)?.user;
    } catch {
      return undefined;
    }
  };
  for (let n = 0; n < 50 && whose() === me.name; n++) await wait(100);
  await wait(TABS_MS);
  sessionStorage.setItem(OTHER_IN_KEY, '1');
  window.location.reload();
}
