import { useMemo } from 'react';
import { portStrip, type StripPort } from '../../engine/portStrip.ts';
import type { Traffic } from '../../engine/topology.ts';
import { useNetworkPlan } from '../../engine/useNetworkPlan.ts';
import { MESSAGES, useLocale, useT } from '../../i18n/index.ts';
import { NIC_SPEED_LABEL } from '../../model/derive.ts';
import { useProject } from '../../store/projectStore.ts';

const FILL: Record<Traffic, string> = {
  vm: 'fill-traffic-vm',
  management: 'fill-traffic-management',
  corosync: 'fill-traffic-corosync',
  storage: 'fill-traffic-storage',
  ceph: 'fill-traffic-ceph',
  backup: 'fill-traffic-backup',
  witness: 'fill-traffic-witness',
};

const ROW = 16;
const BLOCK = 12;
const GAP = 3;
const LABEL = 40;

/**
 * One row per server, one block per NIC port (PLAN.md v1.11 item 6): width by speed, colour
 * by traffic (a bond carrying several kinds shows them as bands), an outline when unused.
 */
export function PortStrip() {
  const config = useProject((s) => s.config);
  const plan = useNetworkPlan();
  const rows = useMemo(() => portStrip(config, plan), [config, plan]);
  const t = useT();
  const locale = useLocale();
  const ts = t.health.sidebar;
  const legend = MESSAGES[locale].engine.topology.legend;

  const describe = (p: StripPort) =>
    ts.portTitle(
      p.name,
      NIC_SPEED_LABEL[p.speed],
      p.traffic.length ? p.traffic.map((x) => legend[x]).join(', ') : ts.portUnused,
    );
  const width =
    LABEL + Math.max(0, ...rows.map((r) => r.ports.reduce((w, p) => w + p.width + GAP, 0)));
  const used = [...new Set(rows.flatMap((r) => r.ports.flatMap((p) => p.traffic)))];

  return (
    <section className="flex flex-col gap-2">
      <h3 className="text-xs font-semibold tracking-wide text-slate-600 uppercase dark:text-slate-400">
        {ts.ports}
      </h3>
      <svg
        viewBox={`0 0 ${width} ${rows.length * ROW}`}
        width={width}
        height={rows.length * ROW}
        className="max-w-full"
        role="img"
        aria-label={rows
          .map((r) => ts.portsRow(r.hostname, r.ports.map(describe).join('; ')))
          .join('. ')}
      >
        {rows.map((r, i) => {
          let x = LABEL;
          return (
            <g key={r.node} transform={`translate(0 ${i * ROW})`}>
              <text
                x={0}
                y={BLOCK - 2}
                className="fill-slate-600 font-mono text-[10px] dark:fill-slate-400"
              >
                {r.hostname}
              </text>
              {r.ports.map((p) => {
                const at = x;
                x += p.width + GAP;
                const band = BLOCK / Math.max(1, p.traffic.length);
                return (
                  <g key={p.name}>
                    <title>{describe(p)}</title>
                    {p.traffic.length ? (
                      p.traffic.map((tr, k) => (
                        <rect
                          key={tr}
                          x={at}
                          y={k * band}
                          width={p.width}
                          height={band}
                          className={FILL[tr]}
                        />
                      ))
                    ) : (
                      <rect
                        x={at + 0.5}
                        y={0.5}
                        width={p.width - 1}
                        height={BLOCK - 1}
                        className="fill-none stroke-slate-400 dark:stroke-slate-600"
                        strokeDasharray="2 2"
                      />
                    )}
                  </g>
                );
              })}
            </g>
          );
        })}
      </svg>
      <ul className="flex flex-wrap gap-x-3 gap-y-1 text-[11px] text-slate-600 dark:text-slate-400">
        {used.map((tr) => (
          <li key={tr} className="flex items-center gap-1">
            <svg width="8" height="8" aria-hidden>
              <rect width="8" height="8" className={FILL[tr]} />
            </svg>
            {legend[tr]}
          </li>
        ))}
      </ul>
      <p className="text-[11px] text-slate-500 dark:text-slate-400">{ts.portsHint}</p>
    </section>
  );
}
