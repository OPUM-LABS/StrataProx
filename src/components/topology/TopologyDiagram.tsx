import { useMemo } from 'react';
import { buildTopology, type Tone, type TopoBox, type TopoNode } from '../../engine/topology.ts';
import { useLocale, useT } from '../../i18n/index.ts';
import { useNetworkPlan } from '../../engine/useNetworkPlan.ts';
import type { WizardStep } from '../../lib/hashNav.ts';
import { useProject } from '../../store/projectStore.ts';

const STROKE: Record<Tone, string> = {
  vm: 'stroke-orange-500',
  storage: 'stroke-sky-500',
  ceph: 'stroke-violet-500',
  management: 'stroke-emerald-500',
  corosync: 'stroke-pink-500',
  backup: 'stroke-teal-500',
  witness: 'stroke-amber-500',
  muted: 'stroke-slate-400 dark:stroke-slate-500',
  danger: 'stroke-red-500',
};
const FILL: Record<Tone, string> = {
  vm: 'fill-orange-500',
  storage: 'fill-sky-500',
  ceph: 'fill-violet-500',
  management: 'fill-emerald-500',
  corosync: 'fill-pink-500',
  backup: 'fill-teal-500',
  witness: 'fill-amber-500',
  muted: 'fill-slate-400',
  danger: 'fill-red-500',
};
const TINT: Record<Tone, string> = {
  vm: 'fill-orange-500/10',
  storage: 'fill-sky-500/10',
  ceph: 'fill-violet-500/10',
  management: 'fill-emerald-500/10',
  corosync: 'fill-pink-500/10',
  backup: 'fill-teal-500/10',
  witness: 'fill-amber-500/10',
  muted: 'fill-white dark:fill-slate-900',
  danger: 'fill-red-500/10',
};
const TEXT = 'fill-slate-800 dark:fill-slate-100';
const SUBTEXT = 'fill-slate-500 dark:fill-slate-400';

interface Props {
  /** Highlight the elements a wizard step controls; null shows everything evenly. */
  focus?: WizardStep | null;
}

/** Live topology of the planned cluster, redrawn from the store on every change. */
export function TopologyDiagram({ focus = null }: Props) {
  const locale = useLocale();
  const config = useProject((s) => s.config);
  const plan = useNetworkPlan();
  const topo = useMemo(() => buildTopology(config, plan, locale), [config, plan, locale]);
  const t = useT();
  const dim = (steps: WizardStep[]) =>
    focus && !steps.includes(focus) ? 'opacity-25' : 'opacity-100';

  return (
    <figure className="flex flex-col gap-2">
      <svg
        viewBox={`0 0 ${topo.width} ${topo.height}`}
        className="h-auto w-full font-sans"
        role="img"
        aria-label={t.wizard.topology.diagramAria(topo.caption)}
      >
        <g fill="none" strokeLinecap="round">
          {topo.edges.map((e) => (
            <g key={e.id} className={`transition-opacity duration-300 ${dim(e.steps)}`}>
              <path
                d={e.d}
                className={STROKE[e.tone]}
                strokeWidth={e.width ?? 1.5}
                strokeDasharray={e.dashed ? '5 4' : undefined}
              />
              {e.label && (
                <text
                  x={e.label.at.x}
                  y={e.label.at.y}
                  textAnchor="middle"
                  className={`${SUBTEXT} text-[9px]`}
                  stroke="none"
                >
                  {e.label.text}
                </text>
              )}
            </g>
          ))}
        </g>

        {topo.boxes.map((b) => (
          <Box key={b.id} box={b} className={dim(b.steps)} />
        ))}
        {topo.nodes.map((n) => (
          <Node key={n.id} node={n} />
        ))}
      </svg>
      <figcaption className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-slate-600 dark:text-slate-400">
        <span>{topo.caption}</span>
        {topo.legend.map((l) => (
          <span key={l.tone} className="inline-flex items-center gap-1.5">
            <svg width="16" height="6" aria-hidden>
              <line x1="0" y1="3" x2="16" y2="3" strokeWidth="2.5" className={STROKE[l.tone]} />
            </svg>
            {l.label}
          </span>
        ))}
      </figcaption>
    </figure>
  );
}

function Box({ box: b, className }: { box: TopoBox; className: string }) {
  if (b.h === 0) {
    return (
      <text
        x={b.x + b.w / 2}
        y={b.y + 10}
        textAnchor="middle"
        className={`text-[10px] font-medium ${FILL[b.tone]} transition-opacity duration-300 ${className}`}
      >
        {b.title}
      </text>
    );
  }
  const small = b.h < 40;
  return (
    <g className={`transition-opacity duration-300 ${className}`}>
      <rect
        x={b.x}
        y={b.y}
        width={b.w}
        height={b.h}
        rx={8}
        className={`${TINT[b.tone]} ${STROKE[b.tone]}`}
        strokeWidth={1.25}
        strokeDasharray={b.dashed ? '5 4' : undefined}
      />
      <text
        x={b.x + b.w / 2}
        y={b.y + (b.sub ? (small ? 12 : 20) : b.h / 2 + 4)}
        textAnchor="middle"
        className={`${TEXT} ${small ? 'text-[10px]' : 'text-[11px]'} font-semibold`}
      >
        {b.title}
      </text>
      {b.sub && (
        <text
          x={b.x + b.w / 2}
          y={b.y + (small ? 24 : 35)}
          textAnchor="middle"
          className={`${SUBTEXT} text-[9px]`}
        >
          {fit(b.sub, b.w - 12, 4.8)}
        </text>
      )}
    </g>
  );
}

function Node({ node: n }: { node: TopoNode }) {
  return (
    <g>
      <rect
        x={n.x}
        y={n.y}
        width={n.w}
        height={n.h}
        rx={10}
        className="fill-white stroke-slate-300 dark:fill-slate-900 dark:stroke-slate-600"
        strokeWidth={1.25}
        strokeDasharray={n.dashed ? '5 4' : undefined}
      />
      <text x={n.x + 10} y={n.y + 18} className={`${TEXT} text-[12px] font-semibold`}>
        {n.title}
      </text>
      <text
        x={n.x + n.w - 10}
        y={n.y + 18}
        textAnchor="end"
        className={`${SUBTEXT} font-mono text-[9px]`}
      >
        {n.sub}
      </text>
      {n.rows.map((r, i) => {
        const y = n.y + 38 + i * 17;
        const labelW = r.label.length * 5.6 + 8;
        return (
          <g key={i}>
            <circle cx={n.x + 13} cy={y - 3} r={3.5} className={FILL[r.tone]} />
            <text x={n.x + 22} y={y} className={`${TEXT} font-mono text-[9.5px]`}>
              {r.label}
            </text>
            <text x={n.x + 22 + labelW} y={y} className={`${SUBTEXT} text-[9px]`}>
              {fit(r.detail, n.w - 30 - labelW, 4.6)}
            </text>
          </g>
        );
      })}
    </g>
  );
}

/** Truncate text to roughly fit a width (SVG text does not wrap). */
function fit(text: string, width: number, charW: number): string {
  const max = Math.max(4, Math.floor(width / charW));
  return text.length > max ? `${text.slice(0, max - 1)}…` : text;
}
