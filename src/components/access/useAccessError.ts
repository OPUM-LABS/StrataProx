// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { useCallback } from 'react';
import { useT } from '../../i18n/index.ts';
import { AccessFailure } from '../../lib/accessApi.ts';

/** What went wrong, in words; `min` = the least characters of a password. */
export function useAccessError(min = 0): (e: unknown) => string {
  const { errors, failures, access } = useT().service;
  return useCallback(
    (e: unknown) => {
      if (!(e instanceof AccessFailure)) return failures.offline;
      const { problem } = e;
      switch (problem.error) {
        case 'locked':
          return errors.locked(problem.minutes);
        case 'short':
          return errors.short(min);
        case 'expired':
          return access.authenticator.expired;
        case 'certificate':
        case 'key':
        case 'encrypted':
        case 'mismatch':
        case 'ended':
          return access.certificate.problems[problem.error];
        case 'offline':
        case 'missing':
        case 'signedOut':
          return failures[problem.error];
        default:
          return errors[problem.error];
      }
    },
    [errors, failures, access, min],
  );
}
