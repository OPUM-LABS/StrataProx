// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { TriangleAlert } from 'lucide-react';
import { useId, useMemo } from 'react';
import { portGroups, type PortGroup, type PortLine } from '../../engine/portList.ts';
import {
  failureOptions,
  sameScenario,
  scenarioFits,
  simulateFailure,
} from '../../engine/failures.ts';
import type { Traffic } from '../../engine/topology.ts';
import { useNetworkPlan } from '../../engine/useNetworkPlan.ts';
import { useLocale, useT } from '../../i18n/index.ts';
import { goToElement } from '../../lib/focusField.ts';
import { toHash } from '../../lib/hashNav.ts';
import { useFailure } from '../../store/failureStore.ts';
import { useHighlight } from '../../store/highlightStore.ts';
import { usePortToOpen } from '../../store/portToOpen.ts';
import { useProject } from '../../store/projectStore.ts';

const DOT: Record<Traffic, string> = {
  vm: 'bg-traffic-vm',
  management: 'bg-traffic-management',
  corosync: 'bg-traffic-corosync',
  storage: 'bg-traffic-storage',
  ceph: 'bg-traffic-ceph',
  backup: 'bg-traffic-backup',
  server: 'bg-traffic-server',
  witness: 'bg-traffic-witness',
};

/** What each port of the servers is for, and where its cable goes; a click opens the port. */
export function PortList() {
  const config = useProject((s) => s.config);
  const plan = useNetworkPlan();
  const locale = useLocale();
  const t = useT().health.sidebar.portList;
  const title = useId();
  // The failure simulated in the live topology, when it fits this plan.
  const scenario = useFailure((s) => s.scenario);
  const failure = useMemo(() => {
    if (!scenario || !scenarioFits(config, plan, scenario)) return null;
    const label = failureOptions(config, plan, locale, true).find((o) => sameScenario(scenario, o.scenario))?.label; // prettier-ignore
    return { lost: simulateFailure(config, plan, scenario, locale).lost, label };
  }, [scenario, config, plan, locale]);
  const groups = useMemo(
    () => portGroups(config, locale, plan, failure?.lost),
    [config, locale, plan, failure],
  );
  return (
    <section className="flex flex-col gap-2" aria-labelledby={title}>
      <h3 id={title} className="text-sm font-semibold">
        {groups.length === 1 && groups[0]!.hosts.length === 1 ? t.titleOne : t.title}
      </h3>
      {failure?.label && (
        <p className="text-[13px] font-medium text-red-700 dark:text-red-400">
          {t.failure(failure.label)}
        </p>
      )}
      {groups.map((g) => (
        <Servers key={g.nodes.join()} group={g} />
      ))}
    </section>
  );
}

/** `pve9` → `pve10`. */
const next = (host: string): string => host.replace(/\d+$/, (n) => String(Number(n) + 1).padStart(n.length, '0')); // prettier-ignore

function Servers({ group: g }: { group: PortGroup }) {
  const t = useT().health.sidebar.portList;
  const { hosts } = g;
  // By their names: where pve3 has left, “pve1 – pve4” would name one that is gone.
  const row = hosts.length > 2 && hosts.every((h, i) => i === 0 || h === next(hosts[i - 1]!));
  return (
    <div className="rounded-sm border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
      <p
        className={`border-b border-slate-200 px-2.5 py-1.5 font-mono text-[13px] font-medium wrap-anywhere dark:border-slate-800 ${g.lost ? 'text-red-700 dark:text-red-400' : ''}`}
      >
        {row ? `${hosts[0]!} – ${hosts.at(-1)!}` : hosts.join(', ')}
        {g.lost && ` · ${t.down}`}
      </p>
      <ul className="divide-y divide-slate-200 dark:divide-slate-800">
        {g.lines.map((l) => (
          <li key={l.names.join()}>
            <Line line={l} node={g.nodes[0]!} />
          </li>
        ))}
      </ul>
    </div>
  );
}

function Line({ line: l, node }: { line: PortLine; node: number }) {
  const t = useT().health.sidebar.portList;
  const ask = usePortToOpen((s) => s.ask);
  const { point } = useHighlight();
  const lit = useHighlight((s) => s.link !== null && s.link === l.lane);
  const muted = 'text-slate-600 dark:text-slate-400';
  const text = (
    <>
      <span className="flex items-baseline justify-between gap-2">
        <span className="min-w-0 font-mono wrap-anywhere">{l.names.join(' + ')}</span>
        <span className={`shrink-0 tabular-nums ${muted}`}>{l.speed}</span>
      </span>
      <span className="flex items-baseline justify-between gap-2">
        <span className={`flex min-w-0 items-baseline gap-1.5 ${l.free ? muted : ''}`}>
          {l.traffic.length > 0 && (
            <span className="flex shrink-0 gap-0.5" aria-hidden>
              {l.traffic.map((x) => (
                <span key={x} className={`h-2 w-2 rounded-full ${DOT[x]}`} />
              ))}
            </span>
          )}
          <span className="min-w-0 wrap-anywhere">{l.use}</span>
        </span>
        {l.to && <span className={`shrink-0 ${muted}`}>{l.to}</span>}
      </span>
      {l.warning && (
        <span className="flex items-center gap-1 font-medium text-amber-800 dark:text-amber-300">
          <TriangleAlert className="h-3.5 w-3.5 shrink-0" aria-hidden />
          {l.warning}
        </span>
      )}
      {l.modules > 0 && <span className={muted}>{t.modules(l.modules)}</span>}
      {(l.lost || l.part > 0) && (
        <span className="font-medium text-red-700 dark:text-red-400">
          {l.lost ? t.lost : t.part(l.part, l.cabled)}
        </span>
      )}
    </>
  );
  const box = `flex w-full flex-col gap-0.5 px-2.5 py-1.5 text-left text-[13px] leading-5 ${l.lost || l.part > 0 ? 'bg-red-500/10' : lit ? 'bg-accent-500/10' : ''}`;
  if (l.ref === '') return <div className={box}>{text}</div>;
  return (
    <button
      type="button"
      title={t.open}
      onPointerEnter={() => point(l.lane)}
      onPointerLeave={() => point(null)}
      onClick={() => {
        ask({ node, ref: l.ref });
        // Its server can stand below others with other ports.
        goToElement(toHash({ view: 'wizard', step: 'network' }), [`[data-servers~="${node}"]`]);
      }}
      className={`${box} cursor-pointer hover:bg-slate-100 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent-500 dark:hover:bg-slate-800`}
    >
      {text}
    </button>
  );
}
