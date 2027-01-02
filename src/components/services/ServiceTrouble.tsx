// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { ArrowRight, Phone } from 'lucide-react';
import { useState } from 'react';
import { startCommand } from '../../engine/guestTrouble.ts';
import type { ServicePart } from '../../engine/services.ts';
import { useDateLocale, useT } from '../../i18n/index.ts';
import { toHash } from '../../lib/hashNav.ts';
import { CommandStep } from '../operation/CommandStep.tsx';
import { useLiveGuests } from '../operation/useLiveGuests.ts';
import { useClusterState } from '../operation/useOperation.ts';
import { inputClass } from '../ui/Field.tsx';
import { PartLine, StateMark } from './ServiceMarks.tsx';
import { notWell, useServices } from './useServices.ts';

const link =
  'inline-flex items-center gap-1 text-sm font-medium text-accent-700 underline underline-offset-2 focus-visible:outline-2 focus-visible:outline-accent-500 dark:text-accent-400';

/** A service does not work: whom to call, what it needs, and its guests in the order they start. */
export function ServiceTrouble() {
  const t = useT().services;
  const views = useServices();
  const live = useLiveGuests();
  const dates = useDateLocale();
  const { readAt } = useClusterState();
  const [chosen, setChosen] = useState('');
  // The one that is not well is likely the reason somebody is here.
  const bad = views.filter(notWell);
  const v =
    views.find((x) => x.service.id === chosen) ??
    (views.length === 1 ? views[0] : bad.length === 1 ? bad[0] : undefined);
  if (views.length === 0)
    return (
      <div className="flex flex-col gap-2 text-sm">
        <p className="max-w-prose">{t.hits.now}</p>
        <a href={toHash({ view: 'services' })} className={link}>
          {t.hits.make}
          <ArrowRight className="h-4 w-4" aria-hidden />
        </a>
      </div>
    );
  const st = t.trouble.steps;
  /** What starts it, on the server beside its name; nothing for one that runs or is gone. */
  const startOf = ({ id, state }: ServicePart) => {
    const g = state === 'off' && live.find((x) => x.id === id);
    return g ? { looks: [], acts: [startCommand(g)] } : undefined;
  };
  return (
    <div className="flex flex-col gap-3">
      <label className="flex w-fit max-w-full flex-col gap-1 text-sm font-medium">
        {t.trouble.which}
        <select
          value={v?.service.id ?? ''}
          onChange={(e) => setChosen(e.target.value)}
          className={`${inputClass} w-auto! font-normal`}
        >
          {!v && <option value="">{t.trouble.choose}</option>}
          {views.map((x) => (
            <option key={x.service.id} value={x.service.id}>
              {x.service.name} · {t.state[x.state]}
            </option>
          ))}
        </select>
      </label>
      {v && (
        <>
          <p className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm">
            <StateMark state={v.state} mayBeOff={v.service.mayBeOff === true} />
            <span className="inline-flex items-center gap-1.5">
              <Phone className="h-4 w-4 shrink-0" aria-hidden />
              <span>
                {t.trouble.call}:{' '}
                <span className="font-medium wrap-anywhere">
                  {v.service.contact || t.trouble.noCall}
                </span>
              </span>
            </span>
          </p>
          {readAt && (
            <p className="text-[13px] text-slate-600 dark:text-slate-400">
              {t.trouble.asOf(
                new Date(readAt).toLocaleString(dates, { dateStyle: 'medium', timeStyle: 'short' }),
              )}
            </p>
          )}
          {v.service.note && (
            <p className="border-l-4 border-accent-500 pl-3 text-sm wrap-anywhere whitespace-pre-wrap">
              {v.service.note}
            </p>
          )}
          <ol className="flex max-w-prose list-decimal flex-col gap-1.5 pl-5 text-sm">
            {v.needs.length > 0 && (
              <li>
                {st.needs(
                  v.needs
                    .map((n) => {
                      const x = views.find((w) => w.service.id === n.id)!;
                      return `${n.name} (${t.state[x.state][0]!.toLowerCase()}${t.state[x.state].slice(1)})`;
                    })
                    .join(', '),
                )}
              </li>
            )}
            <li>
              {st.start}
              <ol className="mt-1 flex list-[lower-alpha] flex-col gap-1 pl-5">
                {v.parts.map((p) => (
                  <li key={p.id}>
                    <CommandStep commands={startOf(p)}>
                      <PartLine part={p} />
                    </CommandStep>
                  </li>
                ))}
              </ol>
            </li>
            <li>{st.all}</li>
            <li>{st.then}</li>
          </ol>
          <a href={toHash({ view: 'services' })} className={link}>
            {t.trouble.edit}
            <ArrowRight className="h-4 w-4" aria-hidden />
          </a>
        </>
      )}
    </div>
  );
}
