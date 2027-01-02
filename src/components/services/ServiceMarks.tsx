// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { CircleCheck, CircleDashed, CircleHelp, OctagonAlert, TriangleAlert } from 'lucide-react';
import { useMemo } from 'react';
import type { PartBackup, ServicePart, ServiceState } from '../../engine/services.ts';
import { useT } from '../../i18n/index.ts';
import { toHash } from '../../lib/hashNav.ts';
import { currentReads } from '../../model/serverFacts.ts';
import { useProject } from '../../store/projectStore.ts';
import { useDoubt } from '../operation/useOperation.ts';

const link =
  'font-medium text-accent-700 underline underline-offset-2 focus-visible:outline-2 focus-visible:outline-accent-500 dark:text-accent-400';
const muted = 'text-slate-600 dark:text-slate-400';
const RED = 'text-red-700 dark:text-red-400';
const YELLOW = 'text-amber-700 dark:text-amber-400';

const STATE: Record<ServiceState, { icon: typeof CircleCheck; className: string }> = {
  on: { icon: CircleCheck, className: 'text-emerald-700 dark:text-emerald-400' },
  part: { icon: TriangleAlert, className: YELLOW },
  off: { icon: OctagonAlert, className: RED },
  unknown: { icon: CircleHelp, className: muted },
  empty: { icon: CircleDashed, className: muted },
};

/** Whether a service runs, in words and as a sign; pale when the read is old. */
export function StateMark({ state, mayBeOff }: { state: ServiceState; mayBeOff?: boolean }) {
  const t = useT().services;
  const { doubt } = useDoubt();
  const { icon: Icon, className } = STATE[state];
  const calm = doubt || (mayBeOff && state !== 'on');
  return (
    <span
      className={`inline-flex items-center gap-1 text-sm font-medium ${calm ? muted : className}`}
    >
      <Icon className="h-4 w-4 shrink-0" aria-hidden />
      {doubt && state !== 'unknown' && state !== 'empty' && `${t.was} `}
      {t.state[state]}
    </span>
  );
}

const BACKUP: Record<PartBackup, string> = {
  ...{ good: muted, unchecked: muted, unknown: muted },
  ...{ late: YELLOW, old: YELLOW, damaged: RED, none: RED },
};

/** One guest of a service: its page, whether and where it runs, and its backup. */
export function PartLine({ part, backup = true }: { part: ServicePart; backup?: boolean }) {
  const t = useT().services;
  const servers = useProject((s) => s.servers);
  const node = useMemo(
    () =>
      Number(Object.entries(currentReads(servers)).find(([, f]) => f.host === part.node)?.[0] ?? 0),
    [servers, part.node],
  );
  const { doubt } = useDoubt();
  const there = part.state === 'on' || part.state === 'off';
  return (
    <span className="flex min-w-0 flex-wrap items-baseline gap-x-2">
      <a href={toHash({ view: 'guests', guest: part.id })} className={`${link} wrap-anywhere`}>
        {part.name}
      </a>
      <span className={muted}>
        <span className="font-mono text-xs">{part.id}</span>
        {' · '}
        <span
          className={part.state === 'off' || part.state === 'gone' ? (doubt ? muted : RED) : ''}
        >
          {t.part[part.state]}
        </span>
        {part.node && (
          <>
            {' · '}
            {node ? (
              <a href={toHash({ view: 'servers', node })} className="underline underline-offset-2">
                {part.node}
              </a>
            ) : (
              part.node
            )}
          </>
        )}
        {backup && there && (
          <>
            {' · '}
            <span className={BACKUP[part.backup]}>{t.backup[part.backup]}</span>
          </>
        )}
      </span>
    </span>
  );
}
