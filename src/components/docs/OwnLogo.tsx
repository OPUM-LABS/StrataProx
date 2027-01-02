// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { useT } from '../../i18n/index.ts';
import { toHash } from '../../lib/hashNav.ts';
import { daysLeft } from '../../lib/licence.ts';
import { localDay } from '../../lib/routines.ts';
import { hasService, isAdmin } from '../../lib/service.ts';
import { useBranding } from '../../store/branding.ts';

/** For administrators: where the own logo is set, and when its licence ends. */
export function OwnLogo() {
  const t = useT().branding.docs;
  const state = useBranding();
  if (!hasService || !isAdmin || !state) return null;
  const { licence } = state;
  if (licence?.state === 'valid') return null;
  const says =
    licence?.state === 'soon'
      ? t.soon(daysLeft(licence.until, localDay()))
      : licence?.state === 'ended'
        ? t.ended
        : null;
  return (
    <p className="text-sm">
      {says && <>{says} </>}
      <a
        href={toHash({ view: 'access' })}
        className="font-medium text-accent-700 underline underline-offset-2 focus-visible:outline-2 focus-visible:outline-accent-500 dark:text-accent-400"
      >
        {says ? t.open : t.offer}
      </a>
    </p>
  );
}
