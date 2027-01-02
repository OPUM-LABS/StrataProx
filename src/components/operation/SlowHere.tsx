// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { ArrowRight } from 'lucide-react';
import { useMemo } from 'react';
import { busiest, SLOW_LINES, weakPoints } from '../../engine/slowness.ts';
import { useEvaluation } from '../../engine/useEvaluation.ts';
import { useT } from '../../i18n/index.ts';
import { goToField } from '../../lib/focusField.ts';
import { toHash } from '../../lib/hashNav.ts';
import { problemsOf } from '../../lib/operation.ts';
import { useProject } from '../../store/projectStore.ts';
import { FindingItems } from '../health/FindingItems.tsx';
import { SEVERITY_STYLE } from '../health/severity.ts';
import { CheckLines } from '../output/CheckLines.tsx';
import { InlineCode } from '../ui/InlineCode.tsx';
import { useLiveGuests } from './useLiveGuests.ts';
import { useClusterState, useForecast } from './useOperation.ts';

const link =
  'inline-flex cursor-pointer items-center gap-1 font-medium text-accent-700 underline underline-offset-2 focus-visible:outline-2 focus-visible:outline-accent-500 dark:text-accent-400';

/** Everything is slow: what is known about this very cluster, beside the steps for any. */
export function SlowHere() {
  const T = useT();
  const t = T.trouble.slowHere;
  const state = useClusterState();
  const evaluation = useEvaluation();
  const servers = useProject((s) => s.servers);
  const guests = useLiveGuests();
  const nights = useForecast();
  const lines = [...problemsOf(state), ...nights].filter((l) => l.help && SLOW_LINES.has(l.help));
  const weak = useMemo(() => weakPoints(evaluation), [evaluation]);
  const busy = useMemo(() => busiest(servers, guests), [servers, guests]);
  const num = (n: number) => T.common.num(String(Math.round(n * 10) / 10));
  return (
    <div className="flex flex-col gap-3 rounded-sm border border-slate-200 bg-slate-50 p-3 dark:border-slate-800 dark:bg-slate-950/40">
      <h4 className="text-sm font-semibold">{t.title}</h4>
      {lines.length > 0 && (
        <div className="flex flex-col gap-1">
          <p className="text-sm">{t.lastRead}</p>
          <CheckLines lines={lines} />
        </div>
      )}
      {weak.length === 0 ? (
        <p className="text-sm">{t.none}</p>
      ) : (
        <ul className="flex flex-col gap-2.5">
          {weak.map((f) => {
            const { icon: Icon, text } = SEVERITY_STYLE[f.severity];
            return (
              <li key={f.ruleId} className="flex max-w-prose gap-2 text-sm">
                <Icon
                  className={`mt-0.5 h-4 w-4 shrink-0 ${text}`}
                  aria-label={T.common.labels.severity[f.severity]}
                />
                <div className="min-w-0">
                  <p className="font-medium">
                    {f.title}
                    {f.status === 'accepted' && (
                      <span className="font-normal"> · {T.health.acceptedRisk}</span>
                    )}
                  </p>
                  <p className="text-slate-600 dark:text-slate-400">
                    <InlineCode text={f.detail} />
                  </p>
                  {/* Which servers, disks or guests: the text speaks of this list. */}
                  <FindingItems items={f.items} links />
                  {!f.live && (
                    <button
                      type="button"
                      className={link}
                      onClick={() => goToField(f.step, f.field)}
                    >
                      {T.health.card.goToSetting}
                      <ArrowRight className="h-3.5 w-3.5" aria-hidden />
                    </button>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      )}
      {busy.length > 0 && (
        <p className="text-sm">
          {t.busy}{' '}
          {busy.map(({ guest: g, cores }, i) => (
            <span key={g.id}>
              {i > 0 && ', '}
              <a href={toHash({ view: 'guests', guest: g.id })} className={link}>
                {g.name || g.id}
              </a>{' '}
              ({t.cores(num(cores), g.cores)})
            </span>
          ))}
        </p>
      )}
    </div>
  );
}
