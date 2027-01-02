// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { useMemo } from 'react';
import { planVlans } from '../../engine/portVlans.ts';
import { useNetworkPlan } from '../../engine/useNetworkPlan.ts';
import { useLocale, useT } from '../../i18n/index.ts';
import { useProject } from '../../store/projectStore.ts';
import { Button } from '../ui/Button.tsx';
import { Info } from '../ui/Info.tsx';

const muted = 'flex items-center gap-1.5 text-xs text-slate-600 dark:text-slate-400';

/**
 * Every VLAN with its colour, as the ports below show it. A click on one or more leaves only their
 * ports bright; the list then stays in sight, as it says why the others are dim.
 */
export function VlanFilter({
  chosen,
  ports,
  onChange,
}: {
  /** Keys as in `planVlans`. */
  chosen: ReadonlySet<string>;
  /** On so many ports they are. */
  ports: number;
  onChange: (chosen: ReadonlySet<string>) => void;
}) {
  const t = useT().wizard.faces.vlans;
  const locale = useLocale();
  const config = useProject((s) => s.config);
  const plan = useNetworkPlan();
  const vlans = useMemo(() => planVlans(config, plan, locale), [config, plan, locale]);
  const on = chosen.size > 0;
  return (
    <div
      className={`flex flex-col gap-2 text-sm ${on ? 'z-[9] -mx-2 rounded-sm bg-white px-2 py-2 sm:sticky sm:top-[calc(var(--header-h,4rem)+var(--guide-h,0px)+2.6rem)] dark:bg-slate-900' : ''}`}
    >
      <div className="flex min-h-7 flex-wrap items-center gap-x-4 gap-y-1">
        <span className="flex items-center gap-1 font-medium">
          {t.title} <Info of={t.title}>{t.how}</Info>
        </span>
        <span className={muted}>
          <span aria-hidden className="h-1 w-6 bg-current" /> {t.line}
        </span>
        <span className={muted}>
          <span aria-hidden className="flex gap-px">
            {[0, 1, 2].map((i) => (
              <span key={i} className="h-1.5 w-1.5 rounded-[1px] bg-current" />
            ))}
          </span>
          {t.square}
        </span>
        <span aria-live="polite" className="ml-auto text-xs">
          {on && t.onPorts(ports)}
        </span>
        {on && (
          <Button className="px-2! py-1! text-xs!" onClick={() => onChange(new Set())}>
            {t.all}
          </Button>
        )}
      </div>
      <ul className="flex flex-wrap gap-1.5">
        {vlans.map((v) => {
          const mine = chosen.has(v.key);
          return (
            <li key={v.key}>
              <button
                type="button"
                aria-pressed={mine}
                title={t.show}
                onClick={() =>
                  onChange(
                    new Set(mine ? [...chosen].filter((k) => k !== v.key) : [...chosen, v.key]),
                  )
                }
                className={`flex cursor-pointer items-center gap-1.5 rounded-sm border px-2 py-1 text-[13px] hover:border-accent-500 focus-visible:outline-2 focus-visible:outline-accent-500 ${
                  mine
                    ? 'border-accent-500 bg-accent-500/14'
                    : `border-slate-300 dark:border-slate-700 ${on ? 'opacity-60' : ''}`
                }`}
              >
                <span
                  aria-hidden
                  className="h-3 w-3 shrink-0 rounded-xs"
                  style={{ background: v.color }}
                />
                <span className="font-mono">{v.key === 'native' ? '–' : v.key}</span>
                <span>{v.names.join(', ')}</span>
              </button>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
