// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import type { SignInRecord } from './serviceTypes.ts';

export const isSignIn = ({ event }: SignInRecord): boolean =>
  event === 'in' || event === 'recovery' || event === 'setup';

/** So many failed attempts are hardly someone mistyping. */
export const MANY_FAILED = 5;

/** Failed attempts since the sign-in before the last one; `records` with the newest first. */
export function failedLately(records: readonly SignInRecord[]): number {
  let signIns = 0;
  let failed = 0;
  for (const r of records) {
    if (isSignIn(r) && ++signIns === 2) break;
    if (r.event === 'failed') failed += r.count ?? 1;
  }
  return failed;
}

/** The last sign-in was with a recovery code, and no other authenticator was set up since. */
export const phoneLost = (records: readonly SignInRecord[]): boolean =>
  records.find((r) => isSignIn(r) || r.event === 'authenticator')?.event === 'recovery';
