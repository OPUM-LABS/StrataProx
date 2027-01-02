// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { RefreshCw } from 'lucide-react';
import { useMemo } from 'react';
import { useDateLocale, useT } from '../../i18n/index.ts';
import type { Into } from '../../lib/pendingReads.ts';
import { toHash } from '../../lib/hashNav.ts';
import { goToPart } from '../../lib/places.ts';
import { hasService } from '../../lib/service.ts';
import { useMayEdit } from '../../store/useMayEdit.ts';
import { currentReads } from '../../model/serverFacts.ts';
import { useLibraryIndex } from '../../store/projectLibrary.ts';
import { useProject } from '../../store/projectStore.ts';
import { openReadWindow } from '../../store/readWindow.ts';
import { useReadOutcome } from '../../store/takeReads.ts';
import { CheckLines } from '../output/CheckLines.tsx';
import { Button } from '../ui/Button.tsx';
import { StopRead } from './StopRead.tsx';
import { useAwayHost } from './useAway.ts';
import { useReading } from './useReading.ts';
import { useSettingUp } from './useSettingUp.ts';

/**
 * When the servers were read, and reading them again: at once if one is connected, else in the
 * window with the other ways. The read goes on when the page is left (layout/Followers.tsx).
 */
export function ReadLine({
  into = 'state',
  primary = false,
  stale = false,
  told = false,
}: {
  into?: Into;
  /** Reading is what comes next here. */
  primary?: boolean;
  /** The last read is too old to say how the servers are now. */
  stale?: boolean;
  /** Why it cannot be read stands beside it already. */
  told?: boolean;
}) {
  const canEdit = useMayEdit();
  const T = useT();
  const t = T.service.reads;
  const r = T.service.reading;
  const dates = useDateLocale();
  const servers = useProject((s) => s.servers);
  const { activeId } = useLibraryIndex();
  const outcome = useReadOutcome(activeId);
  const reading = useReading(into);
  const settingUp = useSettingUp();
  const nodes = useProject((s) => s.config.cluster.deployment === 'cluster' ? s.config.cluster.nodeCount : 1); // prettier-ignore
  const { cluster, backup, failed, busy } = reading;
  const away = useAwayHost(cluster, failed);
  const at = useMemo(
    () =>
      Object.values(currentReads(servers))
        .map((f) => f.collectedAt)
        .filter((d) => Date.parse(d))
        .sort((a, b) => Date.parse(a) - Date.parse(b))
        .at(-1),
    [servers],
  );
  const wrong = outcome?.lines.filter((l) => l.state === 'fail') ?? [];
  const connected = cluster !== undefined || backup !== undefined;
  const running = [cluster, backup].flatMap((s) => (s?.reading ? [s] : []));
  const time = (iso: string) =>
    new Date(iso).toLocaleString(dates, { dateStyle: 'medium', timeStyle: 'short' });
  return (
    <div className="flex flex-col gap-2 text-sm">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
        <span
          className={
            stale
              ? 'font-medium text-amber-800 dark:text-amber-300'
              : 'text-slate-600 dark:text-slate-400'
          }
        >
          {at ? t.at(time(at)) : t.never}
        </span>
        {canEdit && settingUp && (
          <span className="text-slate-600 dark:text-slate-400">{t.settingUp}</span>
        )}
        {canEdit && !settingUp && (
          <Button
            variant={primary ? 'primary' : 'secondary'}
            icon={
              <RefreshCw
                className={`h-4 w-4 ${busy ? 'animate-spin motion-reduce:animate-none' : ''}`}
                aria-hidden
              />
            }
            disabled={
              busy || settingUp === null || (hasService && (!reading.known || reading.outdated))
            }
            onClick={() => (connected ? reading.read() : openReadWindow(into))}
          >
            <span aria-live="polite">{busy ? r.running : at ? r.again : r.now}</span>
          </Button>
        )}
        {/* One for all that is read here; in the panel each has its own beside it. */}
        {canEdit && !told && running.length > 0 && (
          <StopRead
            name={running.map((s) => s.last?.name || s.address).join(', ')}
            server={running.map((s) => s.id)}
          />
        )}
      </div>
      {canEdit && reading.outdated && !told && (
        <p className="text-amber-800 dark:text-amber-300">
          {t.outdated} <ToConnection />
        </p>
      )}
      {away !== '' && (
        <p role="status" className="text-slate-600 dark:text-slate-400">
          {t.away(away)}
        </p>
      )}
      {failed?.error && !away && !reading.outdated && !told && (
        <p role="alert" className="break-words text-red-700 dark:text-red-400">
          {r.failedAt(time(failed.error.at))} {r.kinds[failed.error.kind]} <ToConnection />
          {/* The very server it reads through may be the one that is down. */}
          {failed.error.kind === 'unreachable' && failed.id === cluster?.id && nodes > 1 && (
            <span className="block">
              {t.mayBeDown}{' '}
              <a
                href={toHash({ view: 'trouble' })}
                className="font-medium underline underline-offset-2"
              >
                {T.trouble.title}
              </a>
            </span>
          )}
        </p>
      )}
      {reading.error && (
        <p role="alert" className="text-red-700 dark:text-red-400">
          {T.service.failures[reading.error]}
        </p>
      )}
      <div aria-live="polite" className="empty:hidden">
        {wrong.length > 0 && <CheckLines lines={wrong} />}
      </div>
    </div>
  );
}

function ToConnection() {
  const t = useT().service.reads;
  return (
    <button
      type="button"
      onClick={() => goToPart('connected-servers')}
      className="cursor-pointer font-medium underline underline-offset-2 focus-visible:outline-2 focus-visible:outline-accent-500"
    >
      {t.toConnection}
    </button>
  );
}
