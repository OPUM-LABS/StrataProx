import { useMemo } from 'react';
import { hasSsds, measuredSsds, writesPerDay, type WearState } from '../../engine/measuredWear.ts';
import { useLocale, useT } from '../../i18n/index.ts';
import type { DiskWear } from '../../model/serverFacts.ts';
import { useProject } from '../../store/projectStore.ts';
import { FormSection } from '../ui/FormSection.tsx';

const BAD = 'bg-amber-500/15 text-amber-800 dark:text-amber-300';
const NEUTRAL = 'bg-slate-200 text-slate-800 dark:bg-slate-800 dark:text-slate-200';
const TAG: Record<WearState, string> = {
  failing: BAD,
  worn: BAD,
  soon: BAD,
  errors: BAD,
  watch: NEUTRAL,
  ok: 'bg-emerald-500/12 text-emerald-800 dark:text-emerald-300',
  unknown: NEUTRAL,
};

/** The wear the SSDs of the read servers report (PLAN.md v1.40), the worst first. */
export function SsdWearSection() {
  const stored = useProject((s) => s.servers);
  const all = useT();
  const locale = useLocale();
  const t = all.storage.step.ssdWear;
  const servers = useMemo(() => Object.values(stored), [stored]);
  const ssds = useMemo(() => measuredSsds(servers), [servers]);
  if (!hasSsds(servers)) return null;
  const n = (value: number, digits = 0) =>
    value.toLocaleString(locale, { maximumFractionDigits: digits, useGrouping: false });
  const gb = (bytes: number) => n(bytes / 1e9, bytes < 1e10 ? 1 : 0);
  const rate = (wear: DiskWear) => {
    const { now, average } = writesPerDay(wear);
    if (now === null) return average === null ? '' : t.average(gb(average));
    return average === null ? t.now(gb(now)) : t.nowAndAverage(gb(now), gb(average));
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
              {ssds.map(({ host, disk, wear, state, years }) => (
                <tr
                  key={`${host}/${disk.name}`}
                  className="border-b border-slate-200 align-top last:border-0 dark:border-slate-800"
                >
                  <td className="py-2 pr-3">
                    <span className="font-mono">
                      {host} {disk.name}
                    </span>
                    <span className={`${small} break-words`}>{disk.model}</span>
                  </td>
                  <td className="py-2 pr-3">
                    <span className="font-mono tabular-nums">
                      {wear?.used == null ? '–' : `${n(wear.used)} %`}
                    </span>
                    <span className={small}>
                      {[
                        wear?.written == null ? '' : t.written(n(wear.written / 1e12, 1)),
                        wear?.hours == null ? '' : t.on(n(wear.hours / 8766, 1)),
                        wear?.errors ? t.errors(n(wear.errors)) : '',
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
              ))}
            </tbody>
          </table>
          <p className="text-sm text-slate-600 dark:text-slate-400">{t.hint}</p>
        </>
      )}
    </FormSection>
  );
}
