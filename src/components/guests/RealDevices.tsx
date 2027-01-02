// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { realDevices } from '../../engine/deviceChoice.ts';
import { useLocale, useT } from '../../i18n/index.ts';
import type { LiveGuest } from '../../model/serverFacts.ts';
import { useProject } from '../../store/projectStore.ts';

const cell = 'px-3 py-2 text-left align-top';

/** The devices of a guest that exists, line by line as Proxmox VE shows them. */
export function RealDevices({ live }: { live: LiveGuest }) {
  const servers = useProject((s) => s.servers);
  const locale = useLocale();
  const t = useT().guests.builder.real;
  const devices = realDevices(live, servers, locale);
  if (devices.length === 0) return null;
  return (
    <div className="flex flex-col gap-1.5">
      <h3 className="text-sm font-medium">{t.title}</h3>
      <div className="relative overflow-x-auto bg-white dark:bg-slate-900 rounded-sm border border-slate-200 dark:border-slate-800">
        <table className="w-full text-sm">
          <thead className="border-b border-slate-200 text-xs text-slate-600 dark:border-slate-800 dark:text-slate-400">
            <tr>
              {[t.line, t.path, t.permission].map((h) => (
                <th key={h} scope="col" className={`${cell} py-1.5! font-medium`}>
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
            {devices.map((d) => (
              <tr key={`${d.slot} ${d.ref}`}>
                <td className={cell}>
                  <span className="font-mono text-xs">{d.slot || '–'}</span>
                </td>
                <td className={cell}>
                  <span className="font-mono text-xs break-all">{d.ref}</span>
                  {d.name && (
                    <span className="block text-xs text-slate-600 dark:text-slate-400">
                      {d.name}
                    </span>
                  )}
                </td>
                <td className={cell}>
                  {d.options && <span className="font-mono text-xs">{d.options}</span>}
                  <span className="block text-xs text-slate-600 dark:text-slate-400">
                    {d.access || (d.options ? '' : '–')}
                  </span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {devices.some((d) => !d.slot) && (
        <p className="text-xs text-slate-600 dark:text-slate-400">{t.again}</p>
      )}
    </div>
  );
}
