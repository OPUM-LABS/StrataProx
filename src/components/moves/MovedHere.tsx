// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { useT } from '../../i18n/index.ts';
import { toHash } from '../../lib/hashNav.ts';
import { SOURCE_NAME } from '../../engine/migration.ts';
import { useProject } from '../../store/projectStore.ts';

/** A VM that moved here lately: the old one is still there, the quickest way back of all. */
export function MovedHere({ guest }: { guest: number }) {
  const t = useT().moves;
  const move = useProject((s) => s.moves?.find((m) => m.vmid === guest));
  const source = useProject((s) => s.config.migration.source);
  if (!move || source === 'none' || (move.state !== 'moved' && move.state !== 'confirmed'))
    return null;
  return (
    <p className="border-l-4 border-accent-500 pl-3 text-sm">
      {t.movedHere(SOURCE_NAME[source])}{' '}
      <a
        href={toHash({ view: 'moves' })}
        className="font-medium text-accent-700 underline underline-offset-2 focus-visible:outline-2 focus-visible:outline-accent-500 dark:text-accent-400"
      >
        {t.how.goBack}
      </a>
    </p>
  );
}
