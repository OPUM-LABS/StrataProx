// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { ChevronRight } from 'lucide-react';
import { zfsAdvice, zfsHelps, type CacheVerdict } from '../../engine/zfsAdvice.ts';
import { formatGb } from '../../engine/computeSizing.ts';
import { useT } from '../../i18n/index.ts';
import { useProject } from '../../store/projectStore.ts';
import { Commands } from '../ui/Commands.tsx';
import { FormSection } from '../ui/FormSection.tsx';

const TAG: Record<CacheVerdict, string> = {
  open: 'bg-slate-200 text-slate-800 dark:bg-slate-800 dark:text-slate-200',
  ok: 'bg-emerald-500/12 text-emerald-800 dark:text-emerald-300',
  more: 'bg-amber-500/15 text-amber-800 dark:text-amber-300',
  maybe: 'bg-slate-200 text-slate-800 dark:bg-slate-800 dark:text-slate-200',
  no: 'bg-slate-200 text-slate-800 dark:bg-slate-800 dark:text-slate-200',
};

/** RAM, SLOG, special device and L2ARC: which of them help this plan, and why. */
export function ZfsCacheSection() {
  const config = useProject((s) => s.config);
  const all = useT();
  const t = all.storage.step.zfsCache;
  const advice = zfsAdvice(config);
  // Where nothing is worth it, the card of the storage says so in one line.
  if (!zfsHelps(config)) return null;
  const gb = (n: number) => all.common.num(formatGb(n));

  return (
    <FormSection
      id="zfs-cache"
      title={t.title}
      description={t.description}
      field="storage.zfsAdvice"
    >
      <ul className="divide-y divide-slate-200 bg-white dark:bg-slate-900 rounded-sm border border-slate-200 dark:divide-slate-800 dark:border-slate-800">
        {advice
          .filter((a) => a.verdict === 'more' || a.verdict === 'maybe')
          .map((a) => (
            <li key={a.part}>
              <details open={a.verdict === 'more'} className="group/cache px-4 py-2.5">
                <summary className="flex cursor-pointer list-none flex-wrap items-center gap-x-2 gap-y-1 focus-visible:outline-2 focus-visible:outline-accent-500">
                  <ChevronRight
                    aria-hidden
                    className="h-4 w-4 shrink-0 transition-transform group-open/cache:rotate-90"
                  />
                  <h3 className="flex-1 text-sm font-semibold text-slate-900 dark:text-slate-100">
                    {t.parts[a.part]}
                  </h3>
                  <span className={`rounded-xs px-2 py-0.5 text-xs font-medium ${TAG[a.verdict]}`}>
                    {t.verdicts[a.verdict]}
                  </span>
                </summary>
                <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
                  {a.part === 'ram'
                    ? a.ram
                      ? t.ram[a.reason === 'short' ? 'short' : 'enough'](
                          gb(a.ram.plannedGb),
                          a.ram.ruleGb === null ? null : gb(a.ram.ruleGb),
                        )
                      : t.ram.unknown
                    : a.reason === 'weakSsd'
                      ? t.slogWeak
                      : t[a.part][a.reason === 'hdd' ? 'hdd' : 'ssd']}
                </p>
                {a.command && <Commands text={a.command} />}
              </details>
            </li>
          ))}
      </ul>
    </FormSection>
  );
}
