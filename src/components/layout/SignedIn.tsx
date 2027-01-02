// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { CircleUser } from 'lucide-react';
import { useT } from '../../i18n/index.ts';
import { hasService, madeFor } from '../../lib/service.ts';
import { FIRST_USER } from '../../lib/serviceTypes.ts';
import { useProjectSync } from '../../store/serviceProjects.ts';

/** Who works here: at a shared computer the log and all others go by this name (round 28). */
export function SignedIn({ onAccess }: { onAccess: () => void }) {
  const t = useT().app.topBar;
  const { me } = useProjectSync();
  const name = me || madeFor;
  if (!hasService || !madeFor || name === FIRST_USER) return null;
  return (
    <button
      type="button"
      onClick={onAccess}
      title={t.signedInAs(name)}
      className="inline-flex max-w-40 min-w-0 cursor-pointer items-center gap-1.5 rounded-md px-2 py-1 text-sm text-slate-700 hover:bg-slate-100 focus-visible:outline-2 focus-visible:outline-accent-500 dark:text-slate-300 dark:hover:bg-slate-800"
    >
      <CircleUser className="h-4 w-4 shrink-0" aria-hidden />
      <span className="sr-only">{t.signedIn}</span>
      <span className="truncate">{name}</span>
    </button>
  );
}
