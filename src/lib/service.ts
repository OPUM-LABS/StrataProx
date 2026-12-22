import { useEffect, useState } from 'react';
import { currentLocale } from '../i18n/locale.ts';
import { SERVICE_MARK } from './appInfo.ts';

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

const CHECK_MS = 5 * 60_000;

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

export async function signOut(): Promise<void> {
  try {
    await fetch('./api/logout', { method: 'POST' });
  } finally {
    toLogin();
  }
}
