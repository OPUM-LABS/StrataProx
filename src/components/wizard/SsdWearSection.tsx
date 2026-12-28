import { ChevronRight } from 'lucide-react';
import { Fragment, useMemo } from 'react';
import {
  hasDisks,
  measuredDisks,
  unaskedDisks,
  writesPerDay,
  type WearState,
} from '../../engine/measuredWear.ts';
import { diskPurpose } from '../../engine/realStorage.ts';
import { writerShares, type WriterShare } from '../../engine/ssdWriters.ts';
import { useLocale, useT } from '../../i18n/index.ts';
import type { DiskWear } from '../../model/serverFacts.ts';
import { useProject } from '../../store/projectStore.ts';
import { FormSection } from '../ui/FormSection.tsx';
import { InlineCode } from '../ui/InlineCode.tsx';

const BAD = 'bg-amber-500/15 text-amber-800 dark:text-amber-300';
const NEUTRAL = 'bg-slate-200 text-slate-800 dark:bg-slate-800 dark:text-slate-200';
const TAG: Record<WearState, string> = {
  failing: BAD,
  worn: BAD,
  soon: BAD,
  errors: BAD,
  watch: NEUTRAL,
  ok: 'bg-emerald-500/12 text-emerald-800 dark:text-emerald-300',
  asleep: NEUTRAL,
  unknown: NEUTRAL,
};

/** What the disks of the read servers report: wear of SSDs, bad sectors of hard disks; the worst first. */
export function SsdWearSection() {
  const stored = useProject((s) => s.servers);
  const all = useT();
  const locale = useLocale();
  const t = all.storage.step.ssdWear;
  const servers = useMemo(() => Object.values(stored), [stored]);
  const ssds = useMemo(() => measuredDisks(servers), [servers]);
  if (!hasDisks(servers)) return null;
  const n = (value: number, digits = 0) =>
    value.toLocaleString(locale, { maximumFractionDigits: digits, useGrouping: false });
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
  /** Bad sectors of a hard disk, those that hurt first; null = it does not tell. */
  const spinsText = (wear: DiskWear | null) => {
    if (!wear || (wear.moved === undefined && wear.pending === undefined)) return null;
    const bad = [
      wear.pending ? t.pending(n(wear.pending)) : '',
      wear.moved ? t.moved(n(wear.moved)) : '',
    ].filter(Boolean);
    return bad.length > 0 ? bad.join(', ') : t.noBad;
  };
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
    >
      {ssds && (
        <>
          <div className="overflow-x-auto">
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
                            {[disk.model, purposeOf(host, disk.name)].filter(Boolean).join(' · ')}
                          </span>
                        </td>
                        <td className="py-2 pr-3">
                          <span className="font-medium tabular-nums">
                            {disk.rotational
                              ? (spinsText(wear) ?? '–')
                              : wear?.used == null
                                ? '–'
                                : t.life(n(wear.used))}
                          </span>
                          <span className={small}>
                            {[
                              wear?.written == null ? '' : t.written(n(wear.written / 1e12, 1)),
                              wear?.hours == null ? '' : t.on(n(wear.hours / 8766, 1)),
                              wear?.errors ? t.errors(n(wear.errors)) : '',
                              wear?.temperature ? `${n(wear.temperature)} °C` : '',
                              wear ? rate(wear) : '',
                            ]
                              .filter(Boolean)
                              .join(' · ')}
                          </span>
                        </td>
                        <td className="py-2">
                          <span
                            className={`inline-block rounded-xs px-2 py-0.5 text-xs font-medium ${TAG[state]}`}
                          >
                            {t.states[state]}
                          </span>
                          {years !== null && state !== 'failing' && state !== 'worn' && (
                            <span className={`mt-1 ${small}`}>
                              {years > 10 ? t.leftLong : t.left(n(years, 1))}
                            </span>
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
