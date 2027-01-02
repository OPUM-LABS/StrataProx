// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

/** So long a tab waits for another one that exchanges projects; that takes a second or two. */
export const LOCK_WAIT_MS = 20_000;

type Locks = Pick<LockManager, 'request'>;

/**
 * One tab at a time. A tab that hangs, because its request never ended or the browser put it to
 * sleep, must not keep all others waiting for ever: after a while the lock is taken from it. Both
 * could then write, which the revisions of the projects sort out.
 */
export async function oneTabAtATime(
  run: () => Promise<void>,
  locks: Locks | undefined = typeof navigator !== 'undefined' && 'locks' in navigator ? navigator.locks : undefined, // prettier-ignore
  wait = LOCK_WAIT_MS,
): Promise<void> {
  if (!locks) return run();
  let began = false;
  const once = () => {
    began = true;
    return run();
  };
  const limit = new AbortController();
  const timer = setTimeout(() => limit.abort(), wait);
  try {
    await locks.request('strataprox-sync', { signal: limit.signal }, () => {
      clearTimeout(timer);
      return once();
    });
  } catch (e) {
    // Taken away by another tab while this one worked: that one goes on, and this one's work is done
    // or comes with its next look.
    if (began) {
      if (e instanceof DOMException && e.name === 'AbortError') return;
      throw e;
    }
    await locks.request('strataprox-sync', { steal: true }, once);
  } finally {
    clearTimeout(timer);
  }
}
