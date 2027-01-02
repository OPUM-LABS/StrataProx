// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { useMemo } from 'react';
import { wereOn } from '../../engine/deadServer.ts';
import { useDateLocale, useT } from '../../i18n/index.ts';
import { toHash } from '../../lib/routes.ts';
import { useProject } from '../../store/projectStore.ts';

const link = 'font-medium text-accent-700 underline underline-offset-2 dark:text-accent-400';

/** What was on a server that is off now, and where each of them is today. */
export function WereOn({ node }: { node: number }) {
  const t = useT().servers.were;
  const dates = useDateLocale();
  const config = useProject((s) => s.config);
  const servers = useProject((s) => s.servers);
  const was = useMemo(() => wereOn(config, servers, node), [config, servers, node]);
  if (!was || was.guests.length === 0) return null;
  const host = servers[String(node)]?.host ?? '';
  return (
    <div className="flex flex-col gap-1.5 text-sm">
      <p className="font-medium">
        {t.title(
          new Date(was.readAt).toLocaleString(dates, { dateStyle: 'medium', timeStyle: 'short' }),
        )}{' '}
        {/* prettier-ignore */}
      </p>
      <ul className="flex flex-col divide-y divide-slate-200 dark:divide-slate-800">
        {was.guests.map((g) => (
          <li key={g.id} className="flex flex-wrap justify-between gap-x-4 py-1.5">
            <a href={toHash({ view: 'guests', guest: g.id })} className={link}>
              {g.name || g.id} <span className="font-normal">({g.id})</span>
            </a>
            <span
              className={g.running || !g.ran ? '' : 'font-medium text-red-700 dark:text-red-400'}
            >
              {!g.ran && !g.running
                ? t.wasOff
                : g.running && g.on && g.on !== host
                  ? t.runsOn(g.on)
                  : g.on === null
                    ? t.nowhere
                    : t.still}{' '}
              {/* prettier-ignore */}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}
