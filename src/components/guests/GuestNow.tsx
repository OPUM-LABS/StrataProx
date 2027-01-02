// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { Play, Server, ShieldAlert, Square } from 'lucide-react';
import { useMemo, type ReactNode } from 'react';
import { newestBackup, storedBackups } from '../../engine/storedBackups.ts';
import { useDateLocale, useT } from '../../i18n/index.ts';
import { toHash } from '../../lib/hashNav.ts';
import { goToPart } from '../../lib/places.ts';
import { currentReads, type LiveGuest } from '../../model/serverFacts.ts';
import { useGuestCover } from '../operation/useGuestCover.ts';
import { useDoubt } from '../operation/useOperation.ts';
import { useProject } from '../../store/projectStore.ts';

const link =
  'cursor-pointer font-medium text-accent-700 underline underline-offset-2 focus-visible:outline-2 focus-visible:outline-accent-500 dark:text-accent-400';
const muted = 'text-slate-600 dark:text-slate-400';

/**
 * How the guest is right now, before all its settings: where it runs, what it uses, whether it
 * has a backup. What no read tells is “not known”, never “off” or empty.
 */
export function GuestNow({ live }: { live: LiveGuest }) {
  const T = useT();
  const t = T.guests.now;
  const dates = useDateLocale();
  const servers = useProject((s) => s.servers);
  const { usage, backup, storesRead, node } = useMemo(() => {
    const byNode = Object.entries(currentReads(servers));
    const reads = byNode.map(([, f]) => f);
    const stored = storedBackups(reads);
    return {
      usage: reads.flatMap((f) => f.guestUsage ?? []).find((u) => u.id === live.id),
      backup: stored && newestBackup(stored, live.id),
      storesRead: stored !== null,
      node: Number(byNode.find(([, f]) => f.host === live.node)?.[0] ?? 0),
    };
  }, [servers, live]);
  const { at, doubt } = useDoubt();
  const cover = useGuestCover()?.find((c) => c.guest.id === live.id);
  const tested = useProject((s) => s.restoreTests?.done.findLast((x) => x.guest === live.id));
  const num = (n: number) => T.common.num(String(Math.round(n * 10) / 10));
  const percent = (part: number, all: number) => Math.round((part / all) * 100);
  const unknown = (text: string = t.unknown) => <span className={muted}>{text}</span>;
  const flag = (v: boolean | undefined) => (v === undefined ? unknown() : v ? t.yes : t.no);
  const day = (seconds: number) =>
    new Date(seconds * 1000).toLocaleString(dates, { dateStyle: 'medium', timeStyle: 'short' });
  const rows: [string, ReactNode][] = [
    [
      t.runsOn,
      <span className="inline-flex flex-wrap items-center gap-1.5">
        {live.running ? (
          <Play
            className={`h-3.5 w-3.5 ${doubt ? muted : 'text-emerald-700 dark:text-emerald-400'}`}
            aria-hidden
          />
        ) : (
          <Square className={`h-3.5 w-3.5 ${muted}`} aria-hidden />
        )}
        <Server className="h-3.5 w-3.5 opacity-70" aria-hidden />
        {node ? (
          <a href={toHash({ view: 'servers', node })} className={link}>
            {live.node}
          </a>
        ) : (
          live.node
        )}
        <span className={muted}>{(doubt ? t.was : t)[live.running ? 'running' : 'off']}</span>
      </span>,
    ],
    [
      t.cpu,
      <>
        {t.cores(live.cores)}
        {usage && live.cores > 0
          ? ` · ${t.peak(percent(usage.cpuPeak, live.cores))}`
          : unknown(` · ${t.peakUnknown}`)}
      </>,
    ],
    [
      t.ram,
      <>
        {t.gb(num(live.memoryGb))}
        {usage && live.memoryGb > 0
          ? ` · ${t.peak(percent(usage.memPeakGb, live.memoryGb))}`
          : unknown(` · ${t.peakUnknown}`)}
      </>,
    ],
    [
      t.backup,
      backup ? (
        <>
          {day(backup.newest)}{' '}
          <button type="button" className={link} onClick={() => goToPart('guest-backups')}>
            {backup.verified === null ? t.unchecked : backup.verified ? t.sound : t.damaged}
          </button>
          {cover?.missed && (
            <span className="block text-red-700 dark:text-red-400">
              {T.wizard.backup.stored.missed}
            </span>
          )}
          {backup.verified === false && (
            <ShieldAlert
              className="ml-1 inline h-4 w-4 text-red-700 dark:text-red-400"
              aria-hidden
            />
          )}
        </>
      ) : storesRead ? (
        <span className="font-medium text-red-700 dark:text-red-400">{t.none}</span>
      ) : (
        unknown(live.check?.backup === true ? t.inJob : t.unknown)
      ),
    ],
    ...(tested
      ? [
          [
            t.tested,
            <span className={tested.result === 'ok' ? '' : 'text-red-700 dark:text-red-400'}>
              {new Date(`${tested.day}T12:00:00`).toLocaleDateString(dates, {
                dateStyle: 'medium',
              })}
              {': '}
              {T.guided.restore[tested.result === 'ok' ? 'ok' : 'problem']}
            </span>,
          ] satisfies [string, ReactNode],
        ]
      : []),
    [t.onboot, flag(live.check?.onboot)],
    [t.ha, flag(live.check?.ha)],
  ];
  return (
    <section
      aria-label={t.title}
      className="bg-white dark:bg-slate-900 rounded-sm border border-slate-300 px-4 py-3 dark:border-slate-700"
    >
      {at && (
        <p
          className={`mb-2 text-xs ${doubt ? 'font-medium text-amber-800 dark:text-amber-300' : muted}`}
        >
          {(doubt ? t.doubt : t.readAt)(
            new Date(at).toLocaleString(dates, { dateStyle: 'medium', timeStyle: 'short' }),
          )}
        </p>
      )}
      <dl className="grid grid-cols-1 gap-x-8 gap-y-2 text-sm sm:grid-cols-2 xl:grid-cols-3">
        {rows.map(([k, v]) => (
          <div key={k}>
            <dt className={`text-xs ${muted}`}>{k}</dt>
            <dd className="font-medium wrap-anywhere">{v}</dd>
          </div>
        ))}
      </dl>
      <p className="mt-2 flex flex-wrap gap-x-5 gap-y-1 text-sm">
        <a href={toHash({ view: 'loss', guest: live.id })} className={link}>
          {t.toBackup}
        </a>
        <a href={toHash({ view: 'trouble', guest: live.id })} className={link}>
          {T.trouble.help}
        </a>
        <a href={toHash({ view: 'bring-back', guest: live.id })} className={link}>
          {T.trouble.back.title}
        </a>
      </p>
    </section>
  );
}
