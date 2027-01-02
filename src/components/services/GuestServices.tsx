// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { servicesOf } from '../../engine/services.ts';
import { useT } from '../../i18n/index.ts';
import { toHash } from '../../lib/hashNav.ts';
import { useProject } from '../../store/projectStore.ts';

/** The services a guest is a part of, on its own page; nothing while the project has none. */
export function GuestServices({ guest }: { guest: number }) {
  const t = useT().services.guest;
  const services = useProject((s) => s.services);
  if (!services?.length) return null;
  const mine = servicesOf(services, guest);
  return (
    <p className="text-sm">
      {t.label}{' '}
      <a
        href={toHash({ view: 'services' })}
        className="font-medium text-accent-700 underline underline-offset-2 focus-visible:outline-2 focus-visible:outline-accent-500 dark:text-accent-400"
      >
        {mine.length > 0 ? mine.map((s) => s.name).join(', ') : t.none}
      </a>
      {mine.length === 1 &&
        mine[0]!.guests.length > 1 &&
        ` · ${t.place(mine[0]!.guests.indexOf(guest) + 1, mine[0]!.guests.length)}`}
    </p>
  );
}
