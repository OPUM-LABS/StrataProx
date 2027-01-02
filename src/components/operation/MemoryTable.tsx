// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { Fragment, useMemo } from 'react';
import { useDateLocale, useT } from '../../i18n/index.ts';
import { currentReads, type MemoryPeaks } from '../../model/serverFacts.ts';
import { PhoneTable } from '../ui/PhoneTable.tsx';
import { FormSection } from '../ui/FormSection.tsx';
import { useProject } from '../../store/projectStore.ts';

const kind = 'px-2 py-1.5 align-top text-xs leading-5 font-normal';

/** When the swap of each server was fullest and its RAM shortest, as Proxmox VE recorded it. */
export function MemoryTable() {
  const T = useT();
  const t = T.output.operation.memory;
  const dates = useDateLocale();
  const servers = useProject((s) => s.servers);
  const read = useMemo(
    () => Object.values(currentReads(servers)).filter((f) => f.memoryPeaks),
    [servers],
  );
  if (Object.keys(servers).length === 0) return null;
  if (read.length === 0)
    return (
      <FormSection id="op-memory" title={t.title}>
        <p className="text-sm">{t.unread}</p>
      </FormSection>
    );
  const num = (n: number) => T.common.num(String(Math.round(n * 10) / 10));
  const time = (at: string) =>
    new Date(at).toLocaleString(dates, { dateStyle: 'medium', timeStyle: 'short' });
  const cell = (key: string, value: string | null, at = '') => (
    <td key={key} className="px-2 py-1.5 align-top tabular-nums">
      {value ?? '–'}
      {value && at && (
        <span className="block text-xs whitespace-nowrap text-slate-600 dark:text-slate-400">
          {time(at)}
        </span>
      )}
    </td>
  );
  const swap = (key: string, p: MemoryPeaks['day']) =>
    p?.swap
      ? cell(key, t.of(num(p.swap.usedGb), num(p.swap.totalGb)), p.swap.usedGb > 0 ? p.swap.at : '')
      : cell(key, null);
  const ram = (key: string, p: MemoryPeaks['day']) =>
    p ? cell(key, t.of(num(p.ram.freeGb), num(p.ram.totalGb)), p.ram.at) : cell(key, null);
  return (
    <FormSection id="op-memory" title={t.title} description={t.text}>
      <PhoneTable className="bg-white dark:bg-slate-900 rounded-sm border border-slate-200 dark:border-slate-800">
        <table className="w-full text-left text-sm">
          <thead className="border-b border-slate-200 text-xs text-slate-600 dark:border-slate-800 dark:text-slate-400">
            <tr>
              {[t.server, t.what, t.day, t.month].map((h) => (
                <th key={h} scope="col" className="px-2 py-1.5 font-medium">
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
            {read.map(({ host, memoryPeaks: p }) => (
              <Fragment key={host}>
                <tr>
                  <th
                    scope="rowgroup"
                    rowSpan={2}
                    className="px-2 py-1.5 align-top font-mono text-xs leading-5 font-medium"
                  >
                    {host}
                  </th>
                  <th scope="row" className={kind}>
                    {t.swap}
                  </th>
                  {swap('day', p!.day)}
                  {swap('month', p!.month)}
                </tr>
                <tr>
                  <th scope="row" className={kind}>
                    {t.ram}
                  </th>
                  {ram('day', p!.day)}
                  {ram('month', p!.month)}
                </tr>
              </Fragment>
            ))}
          </tbody>
        </table>
      </PhoneTable>
    </FormSection>
  );
}
