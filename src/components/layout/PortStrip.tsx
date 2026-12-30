import { useId, useMemo } from 'react';
import { portStrip, type StripPort } from '../../engine/portStrip.ts';
import { TRAFFIC, type Traffic } from '../../engine/topology.ts';
import { useHighlight } from '../../store/highlightStore.ts';
import { TrafficLegend } from '../topology/TrafficLegend.tsx';
import { useNetworkPlan } from '../../engine/useNetworkPlan.ts';
import { MESSAGES, useLocale, useT } from '../../i18n/index.ts';
import { useFailure } from '../../store/failureStore.ts';
import { shortName } from '../../model/naming.ts';
import { useProject } from '../../store/projectStore.ts';
import {
  failureOptions,
  sameScenario,
  scenarioFits,
  simulateFailure,
} from '../../engine/failures.ts';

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

/** Blocks are drawn this much wider than portStrip gives them, for legible numbers. */
const SCALE = 1.4;
const ROW = 26;
const BLOCK = 20;
const GAP = 3;
/** Room for the names: as wide as the longest, up to this many characters. */
const MIN_LABEL = 46;
const NAME_CHARS = 16;
const CHAR = 6.7;
/** Extra space between the Ethernet ports and the SAN's HBA ports. */
const HBA_GAP = 8;
/** Height of the hatched band that marks an HBA port, under its number. */
const HBA_BAND = 5;
const w = (p: StripPort) => p.width * SCALE;
/** What is lit together in all rows and in the live topology. */
const laneOf = (p: StripPort) => p.lane ?? p.link;

/**
 * One row per server, one block per NIC port (PLAN.md v1.11 item 6): width by speed, colour
 * by traffic (a bond carrying several kinds shows them as bands), an outline when unused.
 */
export function PortStrip() {
  const config = useProject((s) => s.config);
  const plan = useNetworkPlan();
  const locale = useLocale();
  // The failure simulated in the live topology, when it fits this plan.
  const scenario = useFailure((s) => s.scenario);
  const failure = useMemo(() => {
    if (!scenario || !scenarioFits(config, plan, scenario)) return null;
    const label = failureOptions(config, plan, locale).find((o) =>
      sameScenario(scenario, o.scenario),
    )?.label;
    return { lost: simulateFailure(config, plan, scenario, locale).lost, label };
  }, [scenario, config, plan, locale]);
  const rows = useMemo(() => portStrip(config, plan, failure?.lost), [config, plan, failure]);
  const t = useT();
  const ts = t.health.sidebar;
  const legend = MESSAGES[locale].engine.topology.legend;

  const describe = (p: StripPort) =>
    ts.portTitle(
      p.storage
        ? `${p.name} (${p.storage})`
        : p.link && p.link !== p.name
          ? `${p.name} (${p.link})`
          : p.name,
      p.speedLabel,
      (p.traffic.length ? p.traffic.map((x) => legend[x]).join(', ') : ts.portUnused) +
        (p.lost ? `, ${ts.portLost}` : ''),
    );
  const anyLost = rows.some((r) => r.lost || r.ports.some((p) => p.lost));
  const hatch = `hba-${useId()}`;
  const hbas = rows[0]?.ports.filter((p) => p.kind === 'hba') ?? [];
  const names = rows.map((r) => shortName(r.hostname, NAME_CHARS));
  const labelWidth = Math.max(MIN_LABEL, Math.max(0, ...names.map((n) => n.length)) * CHAR + 6);
  const width =
    labelWidth +
    (hbas.length ? HBA_GAP : 0) +
    Math.max(0, ...rows.map((r) => r.ports.reduce((sum, p) => sum + w(p) + GAP, 0)));
  const used = [...new Set(rows.flatMap((r) => r.ports.flatMap((p) => p.traffic)))];
  // The same highlighting as in the live topology.
  const { pinned, preview, link, point } = useHighlight();
  const known = (x: Traffic | null) => (x && used.includes(x) ? x : null);
  const traffic = known(preview) ?? known(pinned);
  const pointed = rows.some((r) => r.ports.some((p) => laneOf(p) === link)) ? link : null;
  const shade = (p: StripPort, carried?: Traffic) =>
    (
      pointed !== null
        ? laneOf(p) === pointed
        : traffic === null || (carried ? carried === traffic : p.traffic.includes(traffic))
    )
      ? ''
      : 'opacity-25';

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
        <defs>
          <pattern
            id={hatch}
            width="4"
            height="4"
            patternUnits="userSpaceOnUse"
            patternTransform="rotate(45)"
          >
            <rect width="4" height="4" className="fill-traffic-storage" />
            <line
              x1="0"
              y1="0"
              x2="0"
              y2="4"
              className="stroke-slate-50 dark:stroke-slate-950"
              strokeWidth="1.5"
            />
          </pattern>
        </defs>
        {rows.map((r, i) => {
          let x = labelWidth;
          return (
            <g key={r.node} transform={`translate(0 ${i * ROW})`}>
              <text
                x={0}
                y={BLOCK / 2 + 4}
                className={`font-mono text-[11px] ${
                  r.lost
                    ? 'fill-red-600 font-semibold dark:fill-red-400'
                    : 'fill-slate-600 dark:fill-slate-400'
                }`}
              >
                {names[i]}
              </text>
              {r.ports.map((p, k) => {
                if (p.kind === 'hba' && r.ports[k - 1]?.kind === 'nic') x += HBA_GAP;
                const at = x;
                const pw = w(p);
                x += pw + GAP;
                const band = BLOCK / Math.max(1, p.traffic.length);
                return (
                  <g
                    key={p.name}
                    onPointerEnter={() => point(laneOf(p))}
                    onPointerLeave={() => point(null)}
                    className={`transition-opacity duration-300 ${pointed !== null || p.kind === 'hba' ? shade(p) : ''}`}
                  >
                    <title>{describe(p)}</title>
                    {p.kind === 'hba' ? (
                      // Solid behind the number, hatched only in a band below it.
                      <>
                        <rect
                          x={at}
                          y={0}
                          width={pw}
                          height={BLOCK}
                          className="fill-traffic-storage"
                        />
                        <rect
                          x={at}
                          y={BLOCK - HBA_BAND}
                          width={pw}
                          height={HBA_BAND}
                          fill={`url(#${hatch})`}
                        />
                      </>
                    ) : p.traffic.length ? (
                      p.traffic.map((tr, k) => (
                        <rect
                          key={tr}
                          x={at}
                          y={k * band}
                          width={pw}
                          height={band}
                          className={`${FILL[tr]} transition-opacity duration-300 ${pointed === null ? shade(p, tr) : ''}`}
                        />
                      ))
                    ) : (
                      <rect
                        x={at + 0.5}
                        y={0.5}
                        width={pw - 1}
                        height={BLOCK - 1}
                        className="fill-none stroke-slate-400 dark:stroke-slate-600"
                        strokeDasharray="2 2"
                      />
                    )}
                    {p.lost && (
                      <rect
                        x={at + 0.75}
                        y={0.75}
                        width={pw - 1.5}
                        height={BLOCK - 1.5}
                        className="fill-red-500 stroke-red-700 dark:stroke-red-300"
                        strokeWidth={1.5}
                        strokeDasharray="3 2"
                      />
                    )}
                    {p.rdma && (
                      <path
                        d={`M${at + pw - 6} 0 H${at + pw} V6 Z`}
                        className="fill-slate-950 dark:fill-slate-50"
                      />
                    )}
                    <text
                      x={at + pw / 2}
                      y={(p.kind === 'hba' ? BLOCK - HBA_BAND : BLOCK) / 2 + 3.5}
                      textAnchor="middle"
                      aria-hidden
                      className={`font-mono text-[10px] font-semibold ${
                        p.traffic.length || p.lost || p.kind === 'hba'
                          ? 'fill-[#0d0d0f]'
                          : 'fill-slate-500 dark:fill-slate-400'
                      }`}
                    >
                      {p.gbps}
                    </text>
                  </g>
                );
              })}
            </g>
          );
        })}
      </svg>
      <TrafficLegend traffic={TRAFFIC.filter((x) => used.includes(x))} />
      <ul className="flex flex-wrap gap-x-3 gap-y-1 text-[11px] text-slate-600 dark:text-slate-400">
        {rows.some((r) => r.ports.some((p) => p.rdma)) && (
          <li className="flex items-center gap-1">
            <svg width="8" height="8" aria-hidden>
              <path d="M0 0 H8 V8 Z" className="fill-slate-950 dark:fill-slate-50" />
            </svg>
            {ts.rdmaLegend}
          </li>
        )}
        {anyLost && failure?.label && (
          <li className="flex items-center gap-1 font-medium text-red-700 dark:text-red-300">
            <svg width="8" height="8" aria-hidden>
              <rect width="8" height="8" className="fill-red-500" />
            </svg>
            {ts.lostLegend(failure.label)}
          </li>
        )}
        {hbas.length > 0 && (
          <li className="flex items-center gap-1">
            <svg width="8" height="8" aria-hidden>
              <rect width="8" height="8" fill={`url(#${hatch})`} />
            </svg>
            {ts.hbaLegend([...new Set(hbas.map((p) => p.speedLabel))].join(', '))}
          </li>
        )}
      </ul>
      <p className="text-[11px] text-slate-500 dark:text-slate-400">{ts.portsHint}</p>
    </section>
  );
}
