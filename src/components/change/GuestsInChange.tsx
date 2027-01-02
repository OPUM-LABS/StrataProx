// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { ArrowRight } from 'lucide-react';
import { useT } from '../../i18n/index.ts';
import { toHash } from '../../lib/hashNav.ts';
import { useGuestWork } from './useGuestWork.ts';

/** Guests that are planned or changed too: they have their own way, and must not be forgotten. */
export function GuestsInChange() {
  const c = useT().projects.change.guests;
  const open = useGuestWork();
  if (open.length === 0) return null;
  const create = open.filter((r) => r.status === 'planned').length;
  return (
    <section
      aria-label={c.title}
      className="bg-white dark:bg-slate-900 rounded-md border border-slate-300 px-4 py-3 text-sm dark:border-slate-700"
    >
      <p className="font-semibold">
        {c.title}: {c.count(create, open.length - create)}
      </p>
      <p className="mt-0.5 text-slate-600 dark:text-slate-400">{c.text}</p>
      <ul className="mt-2 flex flex-col gap-1">
        {open.map(({ guest, status }) => (
          <li key={guest.id}>
            <a
              href={toHash({ view: 'guests', guest: guest.id })}
              className="inline-flex items-center gap-1 font-medium text-accent-700 underline underline-offset-2 focus-visible:outline-2 focus-visible:outline-accent-500 dark:text-accent-400"
            >
              {guest.name} ({guest.id}): {status === 'planned' ? c.create : c.change}
              <ArrowRight className="h-4 w-4" aria-hidden />
            </a>
          </li>
        ))}
      </ul>
    </section>
  );
}
