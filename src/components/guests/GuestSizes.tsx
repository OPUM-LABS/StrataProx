// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { useMemo } from 'react';
import { guestSizing, type GuestSizing } from '../../engine/guestSizing.ts';
import { memoryText } from '../../engine/memoryTexts.ts';
import { useLocale, useT } from '../../i18n/index.ts';
import { toHash } from '../../lib/hashNav.ts';
import { useProject } from '../../store/projectStore.ts';

/** Guests shown before the rest is only counted. */
const SHOWN = 8;

/** Guests that have more than they use, or less than they need; nothing when no read tells. */
export function GuestSizes() {
  const config = useProject((s) => s.config);
  const servers = useProject((s) => s.servers);
  const T = useT();
  const locale = useLocale();
  const t = T.guests.usage.sizing;
  const report = useMemo(() => guestSizing(config, servers), [config, servers]);
  if (!report || report.told === 0) return null;
  const num = (n: number) => T.common.num(String(n));
  const more = (s: GuestSizing) => [
    s.small?.includes('cpu') && T.guests.list.gaps.cpuSmall,
    s.full && memoryText(s.full, s.guest, locale),
  ];
  const less = (s: GuestSizing) => [
    s.ram && t.ram(num(s.guest.memoryGb), num(s.ram.enoughGb)),
    s.cpu && t.cpu(s.guest.cores, s.cpu.enough),
  ];
  const list = (
    title: string,
    all: GuestSizing[],
    what: (s: GuestSizing) => (string | false | undefined)[],
  ) =>
    all.length > 0 && (
      <div className="flex flex-col gap-1">
        <h4 className="text-sm font-medium">{title}</h4>
        <ul className="flex flex-col divide-y divide-slate-200 text-sm dark:divide-slate-800">
          {all.slice(0, SHOWN).map((s) => (
            <li key={s.guest.id} className="flex flex-wrap justify-between gap-x-4 py-1.5">
              <a
                className="underline underline-offset-2"
                href={toHash({ view: 'guests', guest: s.guest.id })}
              >
                {s.guest.name} ({s.guest.id})
              </a>
              <span className="text-slate-600 tabular-nums dark:text-slate-400">
                {what(s).filter(Boolean).join(' · ')}
              </span>
            </li>
          ))}
        </ul>
        {all.length > SHOWN && (
          <p className="text-xs text-slate-600 dark:text-slate-400">{t.more(all.length - SHOWN)}</p>
        )}
      </div>
    );
  return (
    <section className="flex flex-col gap-3 border-t border-slate-200 pt-4 dark:border-slate-800">
      <div>
        <h3 className="text-sm font-semibold">{t.title}</h3>
        <p className="text-xs text-slate-600 dark:text-slate-400">{t.text}</p>
      </div>
      {report.large.length + report.small.length === 0 ? (
        <p className="text-sm">{t.fits(report.told)}</p>
      ) : (
        <>
          {list(t.small(report.small.length), report.small, more)}
          {list(t.large(report.large.length), report.large, less)}
          {report.freeGb + report.freeCores > 0 && (
            <p className="text-sm font-medium">{t.free(num(report.freeGb), report.freeCores)}</p>
          )}
          <p className="text-xs text-slate-600 dark:text-slate-400">{t.note}</p>
        </>
      )}
    </section>
  );
}
