// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { useMemo } from 'react';
import { asTheyLie } from '../../engine/guestStatus.ts';
import { reachedByOthers } from '../../engine/serverLoss.ts';
import { useT } from '../../i18n/index.ts';
import { useProject } from '../../store/projectStore.ts';
import { Button } from '../ui/Button.tsx';

/**
 * Whom high availability watches. Switched on for the cluster it protects nobody yet, and each guest
 * had to be opened for it on a page of its own: the one left out was noticed in the failover test
 * (round 31).
 */
export function HaGuests() {
  const t = useT().wizard.load.watch;
  const config = useProject((s) => s.config);
  const guests = useProject((s) => s.guests);
  const watch = useProject((s) => s.watchGuests);
  const { able, bound } = useMemo(() => {
    const all = guests.filter((g) => !g.draft);
    const on = new Map(asTheyLie(all).map((g) => [g.id, reachedByOthers(config, g)]));
    return { able: all.filter((g) => on.get(g.id)), bound: all.filter((g) => !on.get(g.id)) };
  }, [config, guests]);
  if (able.length + bound.length === 0) return null;
  const open = able.filter((g) => !g.ha);
  const name = (g: (typeof guests)[number]) => (g.name ? `${g.name} (${g.id})` : String(g.id));
  return (
    <fieldset className="flex flex-col gap-2 text-sm" data-field="guests.ha">
      <legend className="mb-1 font-medium">{t.title(able.length - open.length, able.length)}</legend>
      <div className="flex flex-wrap gap-x-5 gap-y-1">
        {able.map((g) => (
          <label key={g.id} className="flex items-center gap-2">
            <input
              type="checkbox"
              className="h-4 w-4 accent-accent-500"
              checked={g.ha}
              onChange={(e) => watch([g.id], e.target.checked)}
            />
            {name(g)}
          </label>
        ))}
      </div>
      {open.length > 1 && (
        <div>
          <Button
            onClick={() =>
              watch(
                open.map((g) => g.id),
                true,
              )
            }
          >
            {t.all(open.length)}
          </Button>
        </div>
      )}
      {bound.length > 0 && (
        <p className="text-slate-600 dark:text-slate-400">{t.bound(bound.map(name).join(', '))}</p>
      )}
    </fieldset>
  );
}
