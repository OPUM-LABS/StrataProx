import { CircleAlert, CircleCheck, Info, TriangleAlert, Unplug, Wrench } from 'lucide-react';
import { useLayoutEffect, useMemo, useRef, useState } from 'react';
import { sameScenario, type FailureSim } from '../../engine/failures.ts';
import { useFailure } from '../../store/failureStore.ts';
import type { Severity } from '../../engine/switchFailure.ts';
import { fit } from '../../engine/topologySvg.ts';
import {
  buildTopology,
  trafficOf,
  type Carries,
  type Traffic,
  type Tone,
  type TopoBox,
  type TopoLane,
  type TopoNode,
  type TopoPort,
  type TopoRoom,
  type TopoRow,
} from '../../engine/topology.ts';

const ROW_H = 17;
/** A part cut off by the simulated switch failure is drawn red and dashed. */
const tone = (part: { tone: Tone; failed?: boolean }): Tone => (part.failed ? 'danger' : part.tone);
const dash = (part: { dashed?: boolean; failed?: boolean }) =>
  part.failed ? '4 3' : part.dashed ? '5 4' : undefined;
import { useLocale, useT } from '../../i18n/index.ts';
import { useNetworkPlan } from '../../engine/useNetworkPlan.ts';
import { toHash, type WizardStep } from '../../lib/hashNav.ts';
import { repairFor } from '../../engine/changePlan.ts';
import { useProject } from '../../store/projectStore.ts';

const STROKE: Record<Tone, string> = {
  vm: 'stroke-traffic-vm',
  storage: 'stroke-traffic-storage',
  ceph: 'stroke-traffic-ceph',
  management: 'stroke-traffic-management',
  corosync: 'stroke-traffic-corosync',
  backup: 'stroke-traffic-backup',
  witness: 'stroke-traffic-witness',
  muted: 'stroke-slate-400 dark:stroke-slate-500',
  danger: 'stroke-red-500',
};
const FILL: Record<Tone, string> = {
  vm: 'fill-traffic-vm',
  storage: 'fill-traffic-storage',
  ceph: 'fill-traffic-ceph',
  management: 'fill-traffic-management',
  corosync: 'fill-traffic-corosync',
  backup: 'fill-traffic-backup',
  witness: 'fill-traffic-witness',
  muted: 'fill-slate-400',
  danger: 'fill-red-500',
};
const TINT: Record<Tone, string> = {
  vm: 'fill-traffic-vm/10',
  storage: 'fill-traffic-storage/10',
  ceph: 'fill-traffic-ceph/10',
  management: 'fill-traffic-management/10',
  corosync: 'fill-traffic-corosync/10',
  backup: 'fill-traffic-backup/10',
  witness: 'fill-traffic-witness/10',
  muted: 'fill-white dark:fill-slate-900',
  danger: 'fill-red-500/10',
};
const TEXT = 'fill-slate-800 dark:fill-slate-100';
const SUBTEXT = 'fill-slate-500 dark:fill-slate-400';

interface Props {
  /** Highlight the elements a wizard step controls; null shows everything evenly. */
  focus?: WizardStep | null;
  /**
   * Lay the diagram out for this width and scale the drawing to the space it gets, so a big
   * view shows bigger blocks rather than the same blocks further apart. Without it the
   * layout follows the real width, so text keeps its size in the narrow wizard column.
   */
  layoutWidth?: number;
  /** Only the drawing, small: a picture of the plan, not to be used. */
  thumb?: boolean;
}

/** Live topology of the planned cluster, redrawn from the store on every change. */
export function TopologyDiagram({ focus = null, layoutWidth, thumb = false }: Props) {
  const locale = useLocale();
  const config = useProject((s) => s.config);
  const plan = useNetworkPlan();
  // Laid out for the real width, so text keeps its size in the narrow wizard column too.
  const figure = useRef<HTMLElement>(null);
  const [width, setWidth] = useState(760);
  const failure = useFailure((s) => s.scenario);
  const setFailure = useFailure((s) => s.setScenario);
  useLayoutEffect(() => {
    const el = figure.current;
    if (!el || layoutWidth) return;
    const measure = () => {
      const w = Math.round(el.clientWidth);
      // Only re-layout on a real change (scrollbars can make it flicker by a pixel or two).
      if (w > 0) setWidth((old) => (Math.abs(old - w) > 8 ? w : old));
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, [layoutWidth]);
  const layout = layoutWidth ?? width;
  const topo = useMemo(
    () => buildTopology(config, plan, locale, { width: layout, failure }),
    [config, plan, locale, layout, failure],
  );
  const t = useT();

  // In a scaled view, the legend, failure buttons and report grow with the drawing.
  const svgRef = useRef<SVGSVGElement>(null);
  const [zoom, setZoom] = useState(1);
  useLayoutEffect(() => {
    const el = svgRef.current;
    if (!el || !layoutWidth) return;
    const measure = () => {
      const scale = Math.min(el.clientWidth / topo.width, el.clientHeight / topo.height);
      if (scale > 0) setZoom(Math.round(Math.min(1.6, Math.max(1, scale)) * 20) / 20);
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, [layoutWidth, topo.width, topo.height]);

  // Highlighting: a link under the pointer wins over a previewed (hovered or focused)
  // legend entry, which wins over the pinned one. Without any, the wizard step's focus dims
  // (not while a failure is simulated).
  const [pinnedTone, setPinned] = useState<Traffic | null>(null);
  const [preview, setPreview] = useState<Traffic | null>(null);
  const [hoverLink, setHoverLink] = useState<string | null>(null);
  const pinned = topo.legend.some((l) => l.tone === pinnedTone) ? pinnedTone : null;
  const traffic = preview ?? pinned;
  const highlighting = hoverLink !== null || traffic !== null;
  const lit = (part: Carries & { tone: Tone }) => {
    if (hoverLink !== null) return part.link === hoverLink;
    if (traffic !== null) return trafficOf(part).includes(traffic);
    return true;
  };
  /** Opacity class of a part: highlighting first, else the wizard step's focus. */
  const shade = (part: Carries & { tone: Tone; steps: WizardStep[] }) => {
    if (highlighting) {
      // Neutral parts (switches, labels) stay as they are; the lines are what lights up.
      if (!part.link && trafficOf(part).length === 0) return 'opacity-100';
      return lit(part) ? 'opacity-100' : 'opacity-15';
    }
    // A simulated failure shows everything it touches, whatever the step.
    return focus && !failure && !part.steps.includes(focus) ? 'opacity-25' : 'opacity-100';
  };
  const portShade = (part: Carries & { tone: Tone }) => shade({ ...part, steps: ['network'] });
  const rowShade = (part: Carries & { tone: Tone }) =>
    highlighting && (part.link || trafficOf(part).length) && !lit(part) ? 'opacity-25' : '';

  return (
    <figure ref={figure} className="flex flex-col gap-2">
      <svg
        ref={svgRef}
        viewBox={`0 0 ${topo.width} ${topo.height}`}
        className={`h-auto w-full font-sans ${thumb ? 'max-h-36' : layoutWidth ? 'max-h-[60vh]' : ''}`}
        role="img"
        aria-label={t.wizard.topology.diagramAria(topo.caption)}
        // One handler for the whole drawing: whatever carries a link highlights it.
        onPointerOver={(e) => {
          const el = (e.target as Element).closest('[data-link]');
          setHoverLink(el?.getAttribute('data-link') ?? null);
        }}
        onPointerLeave={() => setHoverLink(null)}
      >
        {topo.rooms.map((r) => (
          <RoomFrame key={r.id} room={r} dim={highlighting} />
        ))}
        <g fill="none" strokeLinecap="round">
          {topo.edges.map((e) => (
            <g
              key={e.id}
              data-link={e.link}
              className={`transition-opacity duration-300 ${shade(e)}`}
            >
              {e.link && (
                // A wider invisible stroke, so thin lines are easy to point at.
                <path d={e.d} stroke="transparent" strokeWidth={10} />
              )}
              <path
                d={e.d}
                className={STROKE[tone(e)]}
                strokeWidth={e.width ?? 1.5}
                strokeDasharray={dash(e)}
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

        {topo.lanes.map((l) => (
          <Lane key={l.id} lane={l} className={shade(l)} />
        ))}
        {topo.junctions.map((j, i) => (
          <circle
            key={i}
            cx={j.x}
            cy={j.y}
            r={3}
            data-link={j.link}
            className={`${FILL[tone(j)]} transition-opacity duration-300 ${shade(j)}`}
          />
        ))}

        {topo.rooms.map((r) => (
          <RoomLabel key={r.id} room={r} dim={highlighting} />
        ))}
        {topo.boxes.map((b) => (
          <Box key={b.id} box={b} className={shade(b)} />
        ))}
        {topo.nodes.map((n) => (
          <Node key={n.id} node={n} portShade={portShade} rowShade={rowShade} />
        ))}
      </svg>
      {!thumb && (
        <figcaption
          className="flex flex-col gap-1.5 text-[11px] text-slate-600 dark:text-slate-400"
          style={zoom !== 1 ? { zoom } : undefined}
        >
          <span>{topo.caption}</span>
          {topo.legend.length > 0 && (
            <div
              role="group"
              aria-label={t.wizard.topology.filterLabel}
              title={t.wizard.topology.filterHint}
              className="flex flex-wrap items-center gap-1.5"
            >
              {topo.legend.map((l) => {
                const on = pinned === l.tone;
                return (
                  <button
                    key={l.tone}
                    type="button"
                    aria-pressed={on}
                    onClick={() => setPinned(on ? null : l.tone)}
                    onPointerEnter={() => setPreview(l.tone)}
                    onPointerLeave={() => setPreview(null)}
                    onFocus={() => setPreview(l.tone)}
                    onBlur={() => setPreview(null)}
                    className={`inline-flex items-center gap-1.5 rounded-sm border px-2 py-0.5 transition-colors ${
                      on
                        ? 'border-slate-500 bg-slate-200 font-semibold text-slate-900 dark:border-slate-400 dark:bg-slate-700 dark:text-white'
                        : 'border-slate-200 hover:border-slate-300 hover:text-slate-800 dark:border-slate-700 dark:hover:border-slate-600 dark:hover:text-slate-200'
                    }`}
                  >
                    <svg width="16" height="6" aria-hidden>
                      <line
                        x1="0"
                        y1="3"
                        x2="16"
                        y2="3"
                        strokeWidth="2.5"
                        className={STROKE[l.tone]}
                      />
                    </svg>
                    {l.label}
                  </button>
                );
              })}
            </div>
          )}
          {topo.failureOptions.length > 0 && (
            <div
              role="group"
              aria-label={t.engine.topology.failure.simulate}
              className="flex flex-wrap items-center gap-1.5"
            >
              <span className="mr-1 font-medium">{t.engine.topology.failure.simulate}:</span>
              {topo.failureOptions.map((f) => {
                const on = sameScenario(topo.failure?.scenario, f.scenario);
                return (
                  <button
                    key={f.label}
                    type="button"
                    aria-pressed={on}
                    onClick={() => setFailure(on ? null : f.scenario)}
                    className={`inline-flex items-center gap-1.5 rounded-sm border px-2 py-0.5 transition-colors ${
                      on
                        ? 'border-red-500 bg-red-50 font-semibold text-red-800 dark:border-red-400 dark:bg-red-950/60 dark:text-red-200'
                        : 'border-slate-200 hover:border-slate-300 hover:text-slate-800 dark:border-slate-700 dark:hover:border-slate-600 dark:hover:text-slate-200'
                    }`}
                  >
                    <Unplug className="h-3 w-3" aria-hidden />
                    {f.label}
                  </button>
                );
              })}
            </div>
          )}
          <div role="status" aria-live="polite">
            {topo.failure && <FailureReport failure={topo.failure} />}
          </div>
        </figcaption>
      )}
    </figure>
  );
}

const ROOM_FILL = {
  normal: 'fill-slate-50 dark:fill-slate-900',
  failed: 'fill-red-50 dark:fill-red-950',
};

/** A room (v1.14): a framed area behind what stands in it. */
function RoomFrame({ room: r, dim }: { room: TopoRoom; dim: boolean }) {
  return (
    <rect
      x={r.x}
      y={r.y}
      width={r.w}
      height={r.h}
      rx={8}
      className={`transition-opacity duration-300 ${dim ? 'opacity-40' : ''} ${
        r.failed
          ? `${ROOM_FILL.failed} stroke-red-600 dark:stroke-red-400`
          : `${ROOM_FILL.normal} stroke-slate-300 dark:stroke-slate-700`
      }`}
      strokeWidth={r.failed ? 1.5 : 1}
      strokeDasharray={r.dashed || r.failed ? '5 4' : undefined}
    />
  );
}

/** The room's name in its top left corner, on a tag over the cables that cross it. */
function RoomLabel({ room: r, dim }: { room: TopoRoom; dim: boolean }) {
  const label = fit(r.label, r.w - 20, 5.4);
  return (
    <g className={`transition-opacity duration-300 ${dim ? 'opacity-40' : ''}`}>
      <rect
        x={r.x + 5}
        y={r.y + 3}
        width={label.length * 5.4 + 10}
        height={14}
        rx={3}
        className={r.failed ? ROOM_FILL.failed : ROOM_FILL.normal}
      />
      <text
        x={r.x + 10}
        y={r.y + 13}
        className={`text-[10px] font-semibold ${
          r.failed ? 'fill-red-700 dark:fill-red-300' : SUBTEXT
        }`}
      >
        {label}
      </text>
    </g>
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
  if (b.cells) return <CellBox box={b} className={className} />;
  const small = b.h < 40;
  return (
    <g className={`transition-opacity duration-300 ${className}`}>
      <rect
        x={b.x}
        y={b.y}
        width={b.w}
        height={b.h}
        rx={4}
        className={`${TINT[tone(b)]} ${STROKE[tone(b)]}`}
        strokeWidth={b.failed ? 2 : 1.25}
        strokeDasharray={dash(b)}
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

/** A box with a part under every server (Ceph: the OSDs of each), then its title. */
function CellBox({ box: b, className }: { box: TopoBox; className: string }) {
  return (
    <g className={`transition-opacity duration-300 ${className}`}>
      <rect
        x={b.x}
        y={b.y}
        width={b.w}
        height={b.h}
        rx={4}
        className={`${TINT[b.tone]} ${STROKE[b.tone]}`}
        strokeWidth={1.25}
        strokeDasharray={b.dashed ? '5 4' : undefined}
      />
      {b.cells!.map((c, i) => (
        <g key={i}>
          <rect
            x={c.x}
            y={b.y + 8}
            width={c.w}
            height={20}
            rx={3}
            className={
              c.failed
                ? 'fill-red-50 stroke-red-500 dark:fill-red-950/60 dark:stroke-red-400'
                : 'fill-white/70 stroke-slate-300 dark:fill-slate-900/70 dark:stroke-slate-600'
            }
            strokeWidth={c.failed ? 1.5 : 1}
            strokeDasharray={c.failed ? '4 3' : undefined}
          />
          <text
            x={c.x + c.w / 2}
            y={b.y + 21.5}
            textAnchor="middle"
            className={`${c.failed ? 'fill-red-600 font-semibold dark:fill-red-400' : TEXT} font-mono text-[9.5px]`}
          >
            {fit(c.text, c.w - 8, 5.6)}
          </text>
        </g>
      ))}
      <text x={b.x + 12} y={b.y + 46} className={`${TEXT} text-[11px] font-semibold`}>
        {fit(b.title, b.w - 24, 6)}
      </text>
      {b.sub && (
        <text x={b.x + 12} y={b.y + 60} className={`${SUBTEXT} text-[9.5px]`}>
          {fit(b.sub, b.w - 24, 5)}
        </text>
      )}
    </g>
  );
}

/** An uplink lane: its label on the left, then the line the drops and risers meet. */
function Lane({ lane: l, className }: { lane: TopoLane; className: string }) {
  return (
    <g data-link={l.link} className={`transition-opacity duration-300 ${className}`}>
      <rect x={16} y={l.y - 12} width={l.x2 - 16} height={24} fill="transparent" />
      <line
        x1={l.x1}
        y1={l.y}
        x2={l.x2}
        y2={l.y}
        className={STROKE[tone(l)]}
        strokeWidth={2.5}
        strokeLinecap="round"
        strokeDasharray={dash(l)}
      />
      <circle cx={16 + 4} cy={l.y - (l.detail ? 4 : 0)} r={3.5} className={FILL[tone(l)]} />
      <text
        x={16 + 12}
        y={l.y - (l.detail ? 1 : -3)}
        className={`${TEXT} font-mono text-[10px] font-semibold`}
      >
        {fit(l.label, (l.labelEnd ?? l.x1) - 34, 6)}
      </text>
      {l.detail && (
        <text
          x={16 + 12}
          y={l.y + 11}
          className={`${l.failed ? 'fill-red-600 font-semibold dark:fill-red-400' : SUBTEXT} text-[9px]`}
        >
          {fit(l.detail, (l.labelEnd ?? l.x1) - 34, 4.7)}
        </text>
      )}
    </g>
  );
}

function Node({
  node: n,
  portShade,
  rowShade,
}: {
  node: TopoNode;
  portShade: (part: TopoPort) => string;
  rowShade: (part: TopoRow) => string;
}) {
  return (
    <g>
      <rect
        x={n.x}
        y={n.y}
        width={n.w}
        height={n.h}
        rx={4}
        className={
          n.failed
            ? 'fill-red-50 stroke-red-500 dark:fill-red-950/40 dark:stroke-red-400'
            : 'fill-white stroke-slate-300 dark:fill-slate-900 dark:stroke-slate-600'
        }
        strokeWidth={n.failed ? 2 : 1.25}
        strokeDasharray={dash(n)}
      />
      {n.ports.map((p) => {
        // The name when it fits between its neighbours, else just a port in the lane's colour
        // (the rows of the card name every port anyway).
        const spacing = n.ports.length > 1 ? n.ports[1]!.x - n.ports[0]!.x : n.w;
        const full = p.label.length * 5.4 + 16;
        const named = full <= spacing - 3;
        const w = named ? full : 11;
        return (
          <g
            key={p.label}
            data-link={p.link}
            className={`transition-opacity duration-300 ${portShade(p)}`}
          >
            <rect
              x={p.x - w / 2}
              y={n.y - (named ? 8 : 5.5)}
              width={w}
              height={named ? 15 : 11}
              rx={named ? 4 : 3}
              className="fill-white stroke-slate-300 dark:fill-slate-900 dark:stroke-slate-600"
              strokeWidth={1}
            />
            <circle
              cx={named ? p.x - w / 2 + 6 : p.x}
              cy={n.y - 0.5 + (named ? 0 : 0.5)}
              r={2.5}
              className={FILL[tone(p)]}
            />
            {named && (
              <text
                x={p.x + 3}
                y={n.y + 3}
                textAnchor="middle"
                className={`${TEXT} font-mono text-[8.5px] font-semibold`}
              >
                {p.label}
              </text>
            )}
          </g>
        );
      })}
      <text x={n.x + 10} y={n.y + 24} className={`${TEXT} text-[12px] font-semibold`}>
        {n.title}
      </text>
      <text
        x={n.stacked ? n.x + 10 : n.x + n.w - 10}
        y={n.y + (n.stacked ? 37 : 24)}
        textAnchor={n.stacked ? 'start' : 'end'}
        className={`${n.failed ? 'fill-red-600 font-semibold dark:fill-red-400' : SUBTEXT} font-mono text-[9px]`}
      >
        {n.sub}
      </text>
      {n.rows.map((r, i) => {
        const y = n.y + 44 + (n.stacked ? 12 : 0) + i * 17;
        const labelW = r.label.length * 5.6 + 8;
        return (
          <g
            key={i}
            data-link={r.link}
            className={`transition-opacity duration-300 ${rowShade(r)}`}
          >
            <rect x={n.x + 4} y={y - 11} width={n.w - 8} height={ROW_H} fill="transparent" />
            <circle cx={n.x + 13} cy={y - 3} r={3.5} className={FILL[r.tone]} />
            <text x={n.x + 22} y={y} className={`${TEXT} font-mono text-[9.5px]`}>
              {fit(r.label, n.w - 28, 5.7)}
            </text>
            {n.w - 30 - labelW >= 28 && (
              <text x={n.x + 22 + labelW} y={y} className={`${SUBTEXT} text-[9px]`}>
                {fit(r.detail, n.w - 30 - labelW, 4.6)}
              </text>
            )}
          </g>
        );
      })}
    </g>
  );
}

const SEVERITY_ICON: Record<Severity, { icon: typeof Info; className: string }> = {
  critical: { icon: CircleAlert, className: 'text-red-600 dark:text-red-400' },
  warning: { icon: TriangleAlert, className: 'text-amber-600 dark:text-amber-400' },
  info: { icon: Info, className: 'text-slate-600 dark:text-slate-400' },
};

/** What the simulated switch failure does: the verdict, then each effect, worst first. */
function FailureReport({ failure }: { failure: FailureSim }) {
  const t = useT().engine.topology.failure;
  const config = useProject((s) => s.config);
  const repair = repairFor(config, failure.scenario);
  const ok = failure.verdict === 'ok';
  const box =
    failure.verdict === 'outage'
      ? 'border-red-300 bg-red-50 dark:border-red-900 dark:bg-red-950/40'
      : failure.verdict === 'degraded'
        ? 'border-amber-300 bg-amber-50 dark:border-amber-900 dark:bg-amber-950/40'
        : 'border-emerald-300 bg-emerald-50 dark:border-emerald-900 dark:bg-emerald-950/40';
  const Head = ok ? CircleCheck : failure.verdict === 'outage' ? CircleAlert : TriangleAlert;
  return (
    <div className={`rounded-lg border px-3 py-2 text-xs ${box}`}>
      <p className="flex items-center gap-1.5 font-semibold text-slate-900 dark:text-slate-100">
        <Head className="h-3.5 w-3.5 shrink-0" aria-hidden />
        {t.verdict[failure.verdict]}
      </p>
      <p className="mt-0.5 flex items-center gap-1.5 text-slate-700 dark:text-slate-300">
        <svg width="18" height="6" aria-hidden className="shrink-0">
          <line
            x1="0"
            y1="3"
            x2="18"
            y2="3"
            className="stroke-red-500"
            strokeWidth="2"
            strokeDasharray="4 3"
          />
        </svg>
        {t.redLegend}
      </p>
      {failure.effects.length > 0 && (
        <ul className="mt-1.5 flex flex-col gap-1 text-slate-700 dark:text-slate-300">
          {failure.effects.map((e) => {
            const { icon: Icon, className } = SEVERITY_ICON[e.severity];
            return (
              <li key={e.text} className="flex items-start gap-1.5">
                <Icon className={`mt-px h-3.5 w-3.5 shrink-0 ${className}`} aria-hidden />
                <span>
                  <span className="sr-only">{t.severity[e.severity]} </span>
                  {e.text}
                </span>
              </li>
            );
          })}
        </ul>
      )}
      {repair && (
        <a
          href={toHash({ view: 'change', repair })}
          className="mt-2 inline-flex items-center gap-1.5 font-medium text-accent-700 underline underline-offset-2 hover:text-accent-800 dark:text-accent-400"
        >
          <Wrench className="h-3.5 w-3.5" aria-hidden />
          {t.replace}
        </a>
      )}
    </div>
  );
}
