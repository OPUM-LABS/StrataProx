// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import type { Traffic } from '../../engine/topology.ts';
import { useT } from '../../i18n/index.ts';
import { useHighlight } from '../../store/highlightStore.ts';

const FILL: Record<Traffic, string> = {
  vm: 'fill-traffic-vm',
  management: 'fill-traffic-management',
  corosync: 'fill-traffic-corosync',
  storage: 'fill-traffic-storage',
  ceph: 'fill-traffic-ceph',
  backup: 'fill-traffic-backup',
  server: 'fill-traffic-server',
  witness: 'fill-traffic-witness',
};

/**
 * The colours of the traffic, the same buttons in the live topology and in the port overview:
 * one highlights its traffic in both.
 */
export function TrafficLegend({ traffic }: { traffic: readonly Traffic[] }) {
  const t = useT();
  const { pinned, pin, show } = useHighlight();
  if (traffic.length === 0) return null;
  return (
    <div
      role="group"
      aria-label={t.wizard.topology.filterLabel}
      title={t.wizard.topology.filterHint}
      className="flex flex-wrap items-center gap-1.5"
    >
      {traffic.map((x) => {
        const on = pinned === x;
        return (
          <button
            key={x}
            type="button"
            aria-pressed={on}
            onClick={() => pin(on ? null : x)}
            onPointerEnter={() => show(x)}
            onPointerLeave={() => show(null)}
            onFocus={() => show(x)}
            onBlur={() => show(null)}
            className={`inline-flex items-center gap-1.5 rounded-sm border px-2 py-0.5 text-[11px] transition-colors ${
              on
                ? 'border-slate-500 bg-slate-200 font-semibold text-slate-900 dark:border-slate-400 dark:bg-slate-700 dark:text-white'
                : 'border-slate-200 text-slate-600 hover:border-slate-300 hover:text-slate-800 dark:border-slate-700 dark:text-slate-400 dark:hover:border-slate-600 dark:hover:text-slate-200'
            }`}
          >
            <svg width="9" height="9" aria-hidden>
              <rect width="9" height="9" className={FILL[x]} />
            </svg>
            {t.engine.topology.legend[x]}
          </button>
        );
      })}
    </div>
  );
}
