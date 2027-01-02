// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { useEffect, useState } from 'react';
import { currentLocale } from '../i18n/locale.ts';
import { SERVICE_MARK, USER_MARK } from './appInfo.ts';
import { FIRST_USER, USER_ROLES, type User } from './serviceTypes.ts';

/**
 * Whether the page comes from the self-hosted service (PLAN.md v2.0 item 2). The page itself
 * tells, so the one on GitHub makes no request to find out.
 */
export const hasService =
  typeof document !== 'undefined' &&
  document.querySelector(`meta[name="${SERVICE_MARK}"]`) !== null;

/** Whether this container may also set up new servers (item 5). */
export const canDeploy =
  hasService &&
  document.querySelector<HTMLMetaElement>(`meta[name="${SERVICE_MARK}"]`)?.content === 'deploy';

/** Who is signed in, as the page itself says; what they may do, the service decides. */
export const me: User = (() => {
  const mark =
    typeof document === 'undefined'
      ? undefined
      : document.querySelector<HTMLMetaElement>(`meta[name="${USER_MARK}"]`)?.content;
  const [, role, name] = /^(\w+) (.*)$/.exec(mark ?? '') ?? [];
  const known = USER_ROLES.find((r) => r === role);
  // What the rights are, the list of the projects says (store/access.ts).
  return known
    ? { role: known, name: name!, rights: {} }
    : { role: 'admin', name: FIRST_USER, rights: {} };
})();
/** Who this page was made for; '' = StrataProx has no login. */
export const madeFor: string =
  typeof document !== 'undefined' && document.querySelector(`meta[name="${USER_MARK}"]`)
    ? me.name
    : '';
/** Looks after StrataProx itself; without the service everybody does. */
export const isAdmin = me.role === 'admin';

/** Whether servers without Proxmox VE can be read here, from the ISO StrataProx builds. */
export const readsBare = canDeploy && isAdmin;

const CHECK_MS = 5 * 60_000;
/** Written when somebody signs out, so that the other tabs look at once. */
const SESSION_KEY = 'strataprox:session';

/** True once the service no longer knows the session. */
export function useSignedOut(): boolean {
  const [signedOut, setSignedOut] = useState(false);
  useEffect(() => {
    if (!hasService) return;
    const check = () => {
      if (document.visibilityState !== 'visible') return;
      fetch('./api/session', { cache: 'no-store' }).then(
        (r) => setSignedOut(r.status === 401),
        () => {
          // Not reachable: that says nothing about the session.
        },
      );
    };
    const timer = window.setInterval(check, CHECK_MS);
    document.addEventListener('visibilitychange', check);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', check);
    };
  }, []);
  return signedOut;
}

/** To the login, in the app's language; signing in leads back to the page that is open now. */
export function toLogin(): void {
  window.location.assign(`./login?lang=${currentLocale()}${window.location.hash}`);
}

/** Told to the page before it goes: what one person did is nothing for the next. */
export const SIGNED_OUT = 'strataprox:signed-out';

/** Ends the login; false = StrataProx was not reached. What goes before and after: store/signOut.ts. */
export async function logout(): Promise<boolean> {
  try {
    const r = await fetch('./api/logout', { method: 'POST' });
    return r.ok || r.status === 401;
  } catch {
    return false;
  }
}

/** Said to the other tabs of this browser, which have the same login. */
export const tellTabs = (): void => localStorage.setItem(SESSION_KEY, new Date().toISOString());
/** The same before the copies of somebody else go, as another person has signed in. */
const OTHER = 'other ';
export const tellOther = (): void =>
  localStorage.setItem(SESSION_KEY, `${OTHER}${new Date().toISOString()}`);
/** `other`: somebody is signed in, but it is another person than this page was made for. */
export function onSignedOutElsewhere(then: (other: boolean) => void): void {
  if (!hasService) return;
  window.addEventListener('storage', (e) => {
    if (e.key === SESSION_KEY && e.newValue) then(e.newValue.startsWith(OTHER));
  });
  // The browser can keep the page for “Back”, with all that stood on it.
  window.addEventListener('pageshow', (e) => {
    if (e.persisted) window.location.reload();
  });
}
