// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { ChevronRight } from 'lucide-react';
import { Fragment, useMemo } from 'react';
import { hasDisks, measuredDisks, unaskedDisks, writesPerDay } from '../../engine/measuredWear.ts';
import { diskPurpose } from '../../engine/realStorage.ts';
import { writerShares, type WriterShare } from '../../engine/ssdWriters.ts';
import { useT } from '../../i18n/index.ts';
import type { DiskWear } from '../../model/serverFacts.ts';
import { useProject } from '../../store/projectStore.ts';
import { FormSection } from '../ui/FormSection.tsx';
import { InlineCode } from '../ui/InlineCode.tsx';
import { HEALTH_TAG, useDiskHealth } from './useDiskHealth.ts';
import { useReal } from './useReal.ts';

/** What the disks of the read servers report: wear of SSDs, bad sectors of hard disks; the worst first. */
export function SsdWearSection() {
  const stored = useProject((s) => s.servers);
  const all = useT();
  const t = all.storage.step.ssdWear;
  const servers = useMemo(() => Object.values(stored), [stored]);
  const ssds = useMemo(() => measuredDisks(servers), [servers]);
  const { n, main, errors, left } = useDiskHealth();
  const { table } = useReal();
  if (!hasDisks(servers)) return null;
  const gb = (bytes: number) => n(bytes / 1e9, bytes < 1e10 ? 1 : 0);
  const rate = (wear: DiskWear) => {
    const { now, average } = writesPerDay(wear);
    if (now === null) return average === null ? '' : t.average(gb(average));
    return average === null ? t.now(gb(now)) : t.nowAndAverage(gb(now), gb(average));
  };
  /** Advice for what writes a fifth or more. */
  const tips = (shares: WriterShare[]) =>
    (['backup', 'log', 'rest'] as const)
      .filter((kind) => shares.some((w) => w.kind === kind && w.percent >= 20))
      .map((kind) => t.writers[`${kind}Tip`]);
  const purposeOf = (host: string, disk: string) => {
    const f = servers.find((x) => x.host === host);
    return f ? diskPurpose(f, disk, all.storage.disks.system) : '';
  };
  const head = 'py-1.5 pr-3 font-medium';
  const small = 'block text-xs text-slate-600 dark:text-slate-400';

  return (
    <FormSection
      id="ssd-wear"
      title={t.title}
      description={ssds ? t.description : t.notRead}
      field="storage.measuredWear"
      // What needs a look stands above the table of the storages.
      startsFolded={table !== null}
      aside={ssds && t.count(ssds.length)}
    >
      {ssds && (
        <>
          <div className="relative overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-slate-200 text-left text-xs text-slate-600 dark:border-slate-800 dark:text-slate-400">
                  <th scope="col" className={head}>
                    {t.disk}
                  </th>
                  <th scope="col" className={head}>
                    {t.used}
                  </th>
                  <th scope="col" className="py-1.5 font-medium">
                    {t.state}
                  </th>
                </tr>
              </thead>
              <tbody>
                {ssds.map(({ host, disk, wear, state, years }) => {
                  const shares = writerShares(disk, host, servers, t.writers);
                  const line = 'border-b border-slate-200 last:border-0 dark:border-slate-800';
                  return (
                    <Fragment key={`${host}/${disk.name}`}>
                      <tr className={`align-top ${shares.length > 0 ? '' : line}`}>
                        <td className="py-2 pr-3">
                          <span className="font-mono">
                            {host} {disk.name}
                          </span>
                          <span className={`${small} break-words`}>
                            {[disk.model, disk.serial, purposeOf(host, disk.name)]
                              .filter(Boolean)
                              .join(' · ')}
                          </span>
                        </td>
                        <td className="py-2 pr-3">
                          <span className="font-medium tabular-nums">{main(disk) || '–'}</span>
                          <span className={small}>
                            {[
                              wear?.written == null ? '' : t.written(n(wear.written / 1e12, 1)),
                              wear?.hours == null ? '' : t.on(n(wear.hours / 8766, 1)),
                              errors(disk),
                              wear?.temperature ? `${n(wear.temperature)} °C` : '',
                              wear ? rate(wear) : '',
                            ]
                              .filter(Boolean)
                              .join(' · ')}
                          </span>
                        </td>
                        <td className="py-2">
                          <span
                            className={`inline-block rounded-xs px-2 py-0.5 text-xs font-medium ${HEALTH_TAG[state]}`}
                          >
                            {t.states[state]}
                          </span>
                          {years !== null && state !== 'failing' && (
                            <span className={`mt-1 ${small}`}>{left(years)}</span>
                          )}
                        </td>
                      </tr>
                      {shares.length > 0 && (
                        <tr className={line}>
                          <td colSpan={3} className="pb-2">
                            <details
                              className="group"
                              open={['worn', 'soon', 'watch'].includes(state)}
                            >
                              <summary className="flex w-fit cursor-pointer list-none items-center gap-1 text-xs font-medium [&::-webkit-details-marker]:hidden">
                                <ChevronRight
                                  className="h-3.5 w-3.5 transition-transform group-open:rotate-90"
                                  aria-hidden
                                />
                                {t.writers.title}
                                <span className="sr-only">
                                  ({host} {disk.name})
                                </span>
                              </summary>
                              <div className="mt-1 flex flex-col gap-1.5 pl-4.5 text-xs">
                                <p className="text-slate-600 dark:text-slate-400">
                                  {t.writers.since(n((wear?.recent?.hours ?? 0) / 24))}
                                </p>
                                <ul>
                                  {shares.map((w, i) => (
                                    <li key={i} className="flex items-baseline gap-3 py-0.5">
                                      <span className="min-w-0 flex-1 wrap-anywhere">
                                        {w.label}
                                      </span>
                                      <span className="w-10 shrink-0 text-right font-mono tabular-nums">
                                        {n(w.percent)} %
                                      </span>
                                      <span className="w-16 shrink-0 text-right font-mono tabular-nums">
                                        {t.writers.perDay(gb(w.bytesPerDay))}
                                      </span>
                                    </li>
                                  ))}
                                </ul>
                                {tips(shares).map((tip) => (
                                  <p key={tip} className="text-slate-600 dark:text-slate-400">
                                    <InlineCode text={tip} />
                                  </p>
                                ))}
                              </div>
                            </details>
                          </td>
                        </tr>
                      )}
                    </Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>
          {unaskedDisks(servers) && <p className="text-sm">{t.unasked}</p>}
          <p className="text-sm text-slate-600 dark:text-slate-400">{t.hint}</p>
        </>
      )}
    </FormSection>
  );
}
