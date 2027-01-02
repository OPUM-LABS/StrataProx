// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { ArrowRight } from 'lucide-react';
import { useMemo, type ReactNode } from 'react';
import { affected, type Affected } from '../../engine/services.ts';
import { useT } from '../../i18n/index.ts';
import { toHash } from '../../lib/hashNav.ts';
import { useProject } from '../../store/projectStore.ts';

const link =
  'inline-flex items-center gap-1 font-medium text-accent-700 underline underline-offset-2 focus-visible:outline-2 focus-visible:outline-accent-500 dark:text-accent-400';

/** Which services stand still when these guests stop, and whom to tell. */
export function ServiceHits({
  guests,
  names,
  fine,
  after,
}: {
  guests: readonly number[];
  names: ReadonlyMap<number, string>;
  /** What to say when it hits none; '' = nothing. */
  fine: string;
  /** What becomes of it, behind each. */
  after?: (hit: Affected) => ReactNode;
}) {
  const t = useT().services;
  const services = useProject((s) => s.services);
  const hits = useMemo(() => affected(services ?? [], guests), [services, guests]);
  if (!services?.length)
    return (
      <p className="flex flex-wrap gap-x-2 text-sm">
        {t.hits.noServices}
        <a href={toHash({ view: 'services' })} className={link}>
          {t.hits.make}
          <ArrowRight className="h-4 w-4" aria-hidden />
        </a>
      </p>
    );
  if (hits.length === 0) return fine ? <p className="text-sm">{fine}</p> : null;
  return (
    <ul className="flex flex-col divide-y divide-slate-200 text-sm dark:divide-slate-800">
      {hits.map((h) => (
        <li key={h.service.id} className="flex flex-col py-1.5">
          <span>
            <span className="font-medium">{h.service.name}</span>{' '}
            <span className="text-slate-600 dark:text-slate-400">
              (
              {h.guests.length > 0
                ? h.guests.map((g) => names.get(g) ?? g).join(', ')
                : t.hits.because(h.because.join(', '))}
              )
            </span>
            {after && h.guests.length > 0 && <>: {after(h)}</>}
          </span>
          {h.service.contact && (
            <span className="wrap-anywhere">{t.hits.call(h.service.contact)}</span>
          )}
        </li>
      ))}
    </ul>
  );
}
