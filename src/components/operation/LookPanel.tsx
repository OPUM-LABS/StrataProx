// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { useProject } from '../../store/projectStore.ts';
import {
  ChevronRight,
  CircleCheck,
  CircleHelp,
  OctagonAlert,
  RefreshCw,
  Timer,
  type LucideIcon,
} from 'lucide-react';
import { useMemo } from 'react';
import type { LookLine, LookResult, LookState } from '../../engine/lookNow.ts';
import { useDateLocale, useT } from '../../i18n/index.ts';
import { toHash } from '../../lib/hashNav.ts';
import { goToPart } from '../../lib/places.ts';
import { isAdmin } from '../../lib/service.ts';
import { lookAt, lookWithPassword, type ServiceFailure } from '../../lib/serviceApi.ts';
import { lookNow, useLook } from '../../store/look.ts';
import { useLibraryIndex } from '../../store/projectLibrary.ts';
import { useMayEdit } from '../../store/useMayEdit.ts';
import { ServerLogin } from '../service/ServerLogin.tsx';
import { Button } from '../ui/Button.tsx';
import { InlineCode } from '../ui/InlineCode.tsx';
import { useLookResult, useLookWay } from './useLookResult.ts';
import { useServerViews } from './useServerViews.ts';

const link =
  'font-medium text-accent-700 underline underline-offset-2 focus-visible:outline-2 focus-visible:outline-accent-500 dark:text-accent-400';
const STATE: Record<LookState, { icon: LucideIcon; className: string }> = {
  bad: { icon: OctagonAlert, className: 'text-red-700 dark:text-red-400' },
  unknown: { icon: CircleHelp, className: 'text-amber-700 dark:text-amber-400' },
  now: { icon: Timer, className: 'text-blue-700 dark:text-blue-400' },
  good: { icon: CircleCheck, className: 'text-emerald-700 dark:text-emerald-400' },
};

/** How the servers are just now, at the press of a button: StrataProx asks them and judges it. */
export function LookPanel() {
  const T = useT();
  const t = T.trouble.live;
  const dates = useDateLocale();
  const { activeId } = useLibraryIndex();
  const looked = useLook(activeId);
  const result = useLookResult();
  const way0 = useLookWay();
  const canEdit = useMayEdit();
  const { cluster } = way0;
  const nodes = useProject((s) => s.config.cluster.nodeCount);
  const ask = async () => {
    // Over each server StrataProx is connected to, until one of them answers.
    for (const way of cluster ? [cluster, ...way0.others] : [])
      if (await lookNow(activeId, () => lookAt(way.id))) return;
  };
  const said = looked.problem;
  const { kinds } = T.service.reading;
  const why =
    said === null
      ? ''
      : said === 'outdated'
        ? t.outdated
        : said === 'unreachable'
          ? t.unreachable(cluster?.address ?? '')
          : said === 'empty'
            ? t.empty
            : said in kinds
              ? kinds[said as keyof typeof kinds]
              : // The connection was removed since: nobody did anything wrong.
                said === 'notFound'
                ? t.notConnected
                : T.service.failures[said as ServiceFailure['code']];
  if (!way0.service || !canEdit) return null;
  const time = result && new Date(result.at).toLocaleTimeString(dates, { timeStyle: 'medium' });
  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        {cluster ? (
          <Button
            variant={result ? 'secondary' : 'primary'}
            icon={<RefreshCw className="h-4 w-4" aria-hidden />}
            busy={looked.busy}
            disabled={looked.busy}
            onClick={() => void ask()}
          >
            {result ? t.again : t.look}
          </Button>
        ) : (
          <p className="text-sm">
            {t.notConnected}{' '}
            <button
              type="button"
              className={`${link} cursor-pointer`}
              onClick={() => goToPart('connected-servers')}
            >
              {T.service.reads.connections}
            </button>
          </p>
        )}
        <span role="status" className="text-sm text-slate-600 dark:text-slate-400">
          {looked.busy ? t.asks : result ? t.at(time!) : cluster ? t.text : ''}
        </span>
      </div>
      {isAdmin && cluster && way0.others.length === 0 && nodes > 1 && (
        <p className="max-w-prose text-sm">
          {t.oneWay(cluster.address)}{' '}
          <button
            type="button"
            className={`${link} cursor-pointer`}
            onClick={() => goToPart('connected-servers')}
          >
            {T.service.reads.connections}
          </button>
        </p>
      )}
      {why && !looked.busy && (
        <div role="alert" className="text-sm text-red-700 dark:text-red-400">
          <p>
            {why}{' '}
            {said === 'outdated' && (
              <button
                type="button"
                className={`${link} cursor-pointer`}
                onClick={() => goToPart('connected-servers')}
              >
                {T.service.reads.connections}
              </button>
            )}
          </p>
          {looked.detail && (
            <pre className="mt-1 max-h-40 overflow-auto font-mono text-xs whitespace-pre-wrap">
              {looked.detail}
            </pre>
          )}
        </div>
      )}
      {result && !looked.busy && <LookLines result={result} />}
      {/* The one it is connected to can be the very server that is down. */}
      {isAdmin && (!cluster || (said !== null && !looked.busy)) && (
        <OverAnother key={activeId} not={cluster?.address ?? ''} />
      )}
    </div>
  );
}

function LookLines({ result }: { result: LookResult }) {
  const t = useT().trouble.live;
  const open = result.lines.filter((l) => l.state !== 'good');
  const good = result.lines.filter((l) => l.state === 'good');
  const bad = open.filter((l) => l.state === 'bad').length;
  return (
    <div className="flex flex-col gap-3" aria-live="polite">
      <p className="text-sm font-semibold">{bad > 0 ? t.found(bad) : t.nothing}</p>
      {open.length > 0 && (
        <ul className="flex flex-col gap-2.5">
          {open.map((l, i) => (
            <Line key={i} line={l} />
          ))}
        </ul>
      )}
      {good.length > 0 && (
        <details className="group/good text-sm" open={open.length === 0 || undefined}>
          <summary className="flex cursor-pointer list-none items-center gap-1 font-medium">
            <ChevronRight
              className="h-3.5 w-3.5 transition-transform group-open/good:rotate-90"
              aria-hidden
            />
            {t.good(good.length)}
          </summary>
          <ul className="mt-2 flex flex-col gap-1.5">
            {good.map((l, i) => (
              <Line key={i} line={l} />
            ))}
          </ul>
        </details>
      )}
    </div>
  );
}

function Line({ line: l }: { line: LookLine }) {
  const t = useT().trouble;
  const { icon: Icon, className } = STATE[l.state];
  return (
    <li className="flex items-start gap-2 text-sm">
      <Icon
        className={`mt-0.5 h-4 w-4 shrink-0 ${className}`}
        aria-label={t.live.states[l.state]}
      />
      <div className="min-w-0 max-w-prose">
        <p className={l.state === 'good' ? '' : 'font-medium'}>{l.text}</p>
        {l.todo && (
          <p className="text-slate-600 dark:text-slate-400">
            <InlineCode text={l.todo} />{' '}
            {l.guest !== undefined && (
              <a href={toHash({ view: 'guests', guest: l.guest })} className={link}>
                {t.guest.toPage}
              </a>
            )}
          </p>
        )}
        {l.details && l.details.length > 0 && (
          <pre
            translate="no"
            tabIndex={0}
            className="mt-1 max-h-48 overflow-auto rounded-md bg-slate-100 px-2 py-1.5 font-mono text-xs whitespace-pre-wrap dark:bg-slate-800/60"
          >
            {l.details.join('\n')}
          </pre>
        )}
      </div>
    </li>
  );
}

/** Any server that answers can tell about all: with its root password, which nobody keeps. */
function OverAnother({ not }: { not: string }) {
  const t = useT().trouble.live;
  const { activeId } = useLibraryIndex();
  // One that was away at the last read will hardly answer now.
  const all = useServerViews().filter((s) => s.address);
  const up = all.filter((s) => s.is !== 'off' && s.is !== 'out' && s.is !== 'dead');
  const servers = up.length > 0 ? up : all;
  /** As last read none of them takes a password over SSH: to ask for it helps nobody. */
  const keysOnly = servers.length > 0 && servers.every((s) => s.facts?.setup?.sshPasswords === false); // prettier-ignore
  const first = useMemo(
    () => (servers.find((s) => s.address !== not.split(':')[0]) ?? servers[0])?.address ?? '',
    [servers, not],
  );
  return (
    <details className="group/over text-sm" open={not !== '' || undefined}>
      <summary className="flex cursor-pointer list-none items-center gap-1 font-medium">
        <ChevronRight
          className="h-3.5 w-3.5 transition-transform group-open/over:rotate-90"
          aria-hidden
        />
        {t.over}
      </summary>
      <div className="mt-2 flex max-w-xl flex-col gap-2">
        <p className="text-slate-600 dark:text-slate-400">{keysOnly ? t.overKeys : t.overText}</p>
        {!keysOnly && (
          <ServerLogin
            label={t.address}
            start={first}
            action={t.look}
            onSubmit={async ({ address, hostKey }, password) => {
              const ok = await lookNow(activeId, () =>
                lookWithPassword(address, hostKey, password),
              );
              return ok ? null : t.empty;
            }}
          />
        )}
      </div>
    </details>
  );
}
