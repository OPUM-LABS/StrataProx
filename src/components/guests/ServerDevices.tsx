// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { useMemo } from 'react';
import { deviceRows, devicesRead } from '../../engine/deviceChoice.ts';
import { useT } from '../../i18n/index.ts';
import { toHash } from '../../lib/hashNav.ts';
import { useProject } from '../../store/projectStore.ts';
import { FormSection } from '../ui/FormSection.tsx';
import { useGuestActions } from './useGuestActions.ts';

const cell = 'px-3 py-2 text-left align-top';

/** What the servers have for guests, the mappings of it, and which guest uses it. */
export function ServerDevices() {
  const t = useT().guests.hardware;
  const servers = useProject((s) => s.servers);
  const guests = useProject((s) => s.guests);
  const { live } = useGuestActions();
  const rows = useMemo(() => deviceRows(servers, live?.guests ?? []), [servers, live]);
  if (!devicesRead(servers)) return null;
  return (
    <FormSection id="guests-devices-there" title={t.title} description={t.intro} startsFolded>
      {rows.length === 0 ? (
        <p className="text-sm">{t.none}</p>
      ) : (
        <div className="relative overflow-x-auto bg-white dark:bg-slate-900 rounded-sm border border-slate-200 dark:border-slate-800">
          <table className="w-full text-sm">
            <thead className="border-b border-slate-200 text-xs text-slate-600 dark:border-slate-800 dark:text-slate-400">
              <tr>
                {[t.name, t.nodes, t.mapping, t.guests].map((h) => (
                  <th key={h} scope="col" className={`${cell} py-1.5! font-medium`}>
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
              {rows.map((r) => (
                <tr key={`${r.kind}-${r.key}`}>
                  <td className={`${cell} min-w-48`}>
                    {r.name}
                    <span className="block text-xs text-slate-600 dark:text-slate-400">
                      {t.kind[r.kind]}
                      {r.kind !== 'folder' && <span className="font-mono"> · {r.key}</span>}
                    </span>
                  </td>
                  <td className={cell}>{r.nodes.join(', ')}</td>
                  <td className={`${cell} font-mono text-xs`}>{r.mappings.join(', ') || '–'}</td>
                  <td className={cell}>
                    {r.guests.length === 0
                      ? '–'
                      : r.guests.map((g) => (
                          <span key={g.id} className="block">
                            {guests.some((x) => x.id === g.id) ? (
                              <a
                                href={toHash({ view: 'guests', guest: g.id })}
                                className="underline decoration-slate-400 underline-offset-4"
                              >
                                {g.name}
                              </a>
                            ) : (
                              g.name
                            )}
                          </span>
                        ))}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </FormSection>
  );
}
