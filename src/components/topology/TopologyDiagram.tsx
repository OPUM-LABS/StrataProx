// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { useShallow } from 'zustand/react/shallow';
import { onServers } from '../../engine/onServers.ts';
import { useNotThere } from '../wizard/useNotThere.ts';
import { SideScroll } from '../ui/SideScroll.tsx';
import { useShown } from '../../store/asItRuns.ts';
import { deviceLabel } from '../../engine/deviceList.ts';
import { deviceName } from '../../model/naming.ts';
import { ServerLoss } from '../operation/ServerLoss.tsx';
import { PartCard, type ChosenPart } from './PartCard.tsx';
import { CircleAlert, CircleCheck, Info, TriangleAlert, Unplug, Wrench } from 'lucide-react';
import { type ReactNode, useCallback, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { sameScenario, type FailureSim } from '../../engine/failures.ts';
import { useFailure } from '../../store/failureStore.ts';
import type { Severity } from '../../engine/switchFailure.ts';
import { fit, fitList } from '../../lib/fitText.ts';
import {
  handleY,
  LIGHTS,
  softPath,
  textLines,
  type Front,
  type FrontPart,
  type Light,
  type LightState,
} from '../../engine/topologyFront.ts';
import { liveLooks } from '../../engine/topologyLive.ts';
import { useProject } from '../../store/projectStore.ts';
import { guestsByServer } from '../../engine/guestCompare.ts';
import {
  buildTopology,
  cardLineY,
  strandsOf,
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
  type Topology,
} from '../../engine/topology.ts';

const ROW_H = 17;
/** Parts of other steps, still readable; and what the highlighted link or traffic is not. */
const FADED = 'opacity-70';
const UNLIT = 'opacity-25';
/** A part cut off by the simulated switch failure is drawn red and dashed. */
const tone = (part: { tone: Tone; failed?: boolean }): Tone => (part.failed ? 'danger' : part.tone);
const dash = (part: { dashed?: boolean; failed?: boolean }) =>
  part.failed ? '4 3' : part.dashed ? '5 4' : undefined;
import { useDateLocale, useLocale, useT } from '../../i18n/index.ts';
import { useNetworkPlan } from '../../engine/useNetworkPlan.ts';
import { toHash, type WizardStep } from '../../lib/hashNav.ts';
import { goToField } from '../../lib/focusField.ts';
import { useHighlight } from '../../store/highlightStore.ts';
import { useEvaluation } from '../../engine/useEvaluation.ts';
import {
  findingSigns,
  liveState,
  signSpots,
  nameKeyOf,
  namesTarget,
  targetOf,
  type LiveState,
  type SignKind,
  type Spot,
  type Target,
} from '../../engine/topologySigns.ts';
import { portKey, reachOf, saysOf } from '../../engine/topologyReach.ts';
import { PointerTip } from './PointerTip.tsx';
import { usePointed } from './usePointed.ts';
import { SignMark } from './SignMark.tsx';
import { TrafficLegend } from './TrafficLegend.tsx';
import { repairFor } from '../../engine/changePlan.ts';

const STROKE: Record<Tone, string> = {
  vm: 'stroke-traffic-vm',
  storage: 'stroke-traffic-storage',
  ceph: 'stroke-traffic-ceph',
  management: 'stroke-traffic-management',
  corosync: 'stroke-traffic-corosync',
  backup: 'stroke-traffic-backup',
  server: 'stroke-traffic-server',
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
  server: 'fill-traffic-server',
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
  server: 'fill-traffic-server/10',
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
  /** In the big view: 1 = all of it is in view; more, and it scrolls. */
  magnify?: number;
  /** Only the drawing, small: a picture of the plan, not to be used. */
  thumb?: boolean;
  /** Called before a click leads to a setting, e.g. to close the dialog around it. */
  onLeave?: () => void;
}

/** Made smaller than this, its writing is too small … */
const READABLE = 0.85;
/** … on a phone, that is: a larger screen shows all of it at once, and has the wide view. */
const PHONE = 560;

/** Live topology of the planned cluster, redrawn from the store on every change. */
export function TopologyDiagram({
  focus = null,
  layoutWidth,
  magnify = 1,
  thumb = false,
  onLeave,
}: Props) {
  const locale = useLocale();
  const { config, servers, guests } = useShown();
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
  const project = useProject(useShallow(({ updateRound, nicRound, history, change }) => ({ updateRound, nicRound, history, change }))); // prettier-ignore
  const live = useMemo(
    () => liveState(config, plan, servers, locale, project),
    [config, plan, servers, locale, project],
  );
  const backupServer = useProject((s) => s.backupServer);
  const topo = useMemo(
    () =>
      buildTopology(config, plan, locale, {
        width: layout,
        failure,
        real: onServers(config, plan, servers, guests),
        guests: guestsByServer(config, servers),
        looks: liveLooks(config, plan, servers, live, backupServer),
      }),
    [config, plan, locale, layout, failure, servers, guests, live, backupServer],
  );
  const t = useT();
  // On a phone the drawing keeps its size and is moved sideways: shrunk, nobody could read it.
  const scrolls = !layoutWidth && !thumb && width < PHONE && width < topo.width * READABLE;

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

  // Highlighting: the part under the pointer wins, or the one with the focus or its card open;
  // then a link pointed at in the port overview, a previewed (hovered or focused) legend entry and
  // the pinned one. Without any, the wizard step's focus dims (not while a failure is simulated).
  // Shared with the port overview, whose colours mean the same.
  const { pinned, preview, link } = useHighlight();
  /** What was clicked and can have a name. */
  const [card, setCard] = useState<(ChosenPart & { part: string }) | null>(null);
  const { key: pointed, tip, handlers } = usePointed(topo);
  const key = thumb ? null : (pointed ?? card?.part ?? null);
  const reach = useMemo(() => (key === null ? null : reachOf(topo, key)), [topo, key]);
  const says = useMemo(() => {
    const of = tip && saysOf(topo, tip.key, t);
    if (tip?.sign) return { title: tip.sign, lines: of ? [of.title] : [] };
    // A short name alone stands on the part itself.
    return of && (of.lines.length > 0 || of.title.length > 30) ? of : null;
  }, [topo, tip, t]);
  const known = (x: Traffic | null) => (topo.legend.some((l) => l.tone === x) ? x : null);
  const traffic = known(preview) ?? known(pinned);
  const hoverLink =
    topo.lanes.some((l) => l.link === link) || (link === 'mesh' && plan.mesh) ? link : null;
  const highlighting = reach !== null || hoverLink !== null || traffic !== null;
  const lit = (part: Carries & { tone: Tone }) => {
    if (hoverLink !== null) return part.link === hoverLink;
    if (traffic !== null) return trafficOf(part).includes(traffic);
    return true;
  };
  /** Opacity class of a part: highlighting first, else the wizard step's focus. */
  const shade = (part: Carries & { tone: Tone; steps: WizardStep[] }, id: string) => {
    if (reach) return reach.lit.has(id) ? 'opacity-100' : UNLIT;
    if (highlighting) {
      // Neutral parts (switches, labels) stay as they are; the lines are what lights up.
      if (!part.link && trafficOf(part).length === 0) return 'opacity-100';
      return lit(part) ? 'opacity-100' : UNLIT;
    }
    // A simulated failure shows everything it touches, whatever the step.
    return focus && !failure && !part.steps.includes(focus) ? FADED : 'opacity-100';
  };
  /** Of a server as a whole: it is dimmed only when something else is pointed at. */
  const nodeShade = (n: TopoNode) => (reach && !reach.lit.has(n.id) ? UNLIT : '');
  /** Something in a box or server; it does not fade twice. */
  const innerShade = (part: Carries & { tone: Tone }, id: string | undefined, outer: string) => {
    if (reach) return reach.lit.has(outer) && id !== undefined && !reach.lit.has(id) ? UNLIT : '';
    return highlighting && (part.link || trafficOf(part).length) && !lit(part) ? UNLIT : '';
  };
  const partShade = (outer: string) => (p: FrontPart) => {
    // Free ports and disks belong to nothing.
    if (reach && !p.key) return reach.lit.has(outer) ? UNLIT : '';
    return innerShade(p, p.key, outer);
  };
  /** Of a shared line, only the strands that are meant stay bright. */
  const strandShade = (part: Carries & { tone: Tone }) => (s: Tone) => {
    if (s === 'danger') return '';
    if (reach) return meant(part) && !(reach.as as readonly Tone[]).includes(s) ? UNLIT : '';
    return hoverLink === null && traffic !== null && s !== traffic ? UNLIT : '';
  };
  /** It carries what is pointed at beside other traffic. */
  const meant = (part: Carries & { tone: Tone }) =>
    reach !== null && trafficOf(part).some((x) => reach.as.includes(x));
  /** Beads run along the lines that light up; a dashed line is a spare or only planned. */
  const flows = (
    part: Carries & { tone: Tone; failed?: boolean; dashed?: boolean },
    id: string,
  ) => {
    if (thumb || !highlighting || part.failed) return false;
    return reach ? reach.flow.has(id) : !part.dashed && lit(part);
  };
  /** In the strand of what is meant; in the middle of a cable where that is all of it. */
  const flowing = (part: Carries & { tone: Tone }, id: string) => {
    const back = reach?.flow.get(id) ?? false;
    const one = [{ tone: reach?.beads ?? part.tone, offset: 0, back }];
    if (trafficOf(part).length < 2) return one;
    if (reach)
      return meant(part)
        ? strandsOf(part, 1)
            .filter((x) => (reach.as as readonly Tone[]).includes(x.tone))
            .slice(0, reach.beads ? 1 : undefined)
            .map((x) => ({ tone: reach.beads ?? x.tone, offset: x.offset, back }))
        : one;
    return hoverLink !== null
      ? one
      : strandsOf(part, 1)
          .filter((x) => x.tone === traffic)
          .map((x) => ({ ...x, back }));
  };
  /** Disks and ports at work: those of the storage, the backups or the traffic that is meant. */
  const works = (p: FrontPart) =>
    !thumb &&
    p.key !== undefined &&
    (reach
      ? reach.beads !== undefined && reach.lit.has(p.key)
      : hoverLink === null && traffic !== null && trafficOf(p).includes(traffic));

  const { findings } = useEvaluation();
  const marks = useMemo(() => findingSigns(findings, config, topo), [findings, config, topo]);
  // Not while a failure is simulated: then the drawing shows only what that one takes down.
  const signed = !thumb && !topo.failure;
  const spots = signed ? signSpots(topo, [...marks.signs, ...(live?.signs ?? [])], config) : [];
  /** Leads to a setting; without it, the parts are no links. */
  const open = thumb
    ? null
    : (target: Target) => {
        onLeave?.();
        goToField(target.step, target.field);
      };

  /** What a box is, also when it has a name: `Switch A`. */
  const boxLabel = (b: TopoBox) => {
    const key = nameKeyOf(b.id, config);
    return key && deviceName(config, key) ? deviceLabel(config, key, locale) : b.title;
  };
  /** The box that scrolls is always there where one can be: turning a phone must not start anew. */
  const svgIn = (svg: React.ReactNode) =>
    layoutWidth || thumb ? svg : <SideScroll more={t.wizard.topology.moreRight}>{svg}</SideScroll>;
  const closeCard = useCallback(() => setCard(null), []);
  const choose: Choose = (part, key, label, target, el) => {
    if (!open) return;
    const go = (to: Target) => () => {
      setCard(null);
      open(to);
    };
    // Once more on the same part closes it.
    if (card?.key === key) return setCard(null);
    setCard({
      ...{ part, key, label, el },
      goNames: go(namesTarget(key)),
      ...(target ? { go: go(target) } : {}),
    });
  };

  return (
    <figure ref={figure} className="relative flex flex-col gap-2">
      {svgIn(
        <svg
          ref={svgRef}
          viewBox={`0 0 ${topo.width} ${topo.height}`}
          className={`h-auto w-full font-sans ${thumb ? 'max-h-36' : layoutWidth ? 'max-w-none' : ''}`}
          // As high as the window leaves room for, with the legend under it.
          style={scrolls ? { width: topo.width * 1.35, maxWidth: 'none' } : layoutWidth && !thumb ? { width: `${magnify * 100}%`, maxHeight: `calc((100vh - 17rem) * ${magnify})` } : undefined} // prettier-ignore
          // Its parts are links to their settings; a picture could not hold any.
          role={thumb ? 'img' : 'group'}
          aria-label={t.wizard.topology.diagramAria(topo.caption)}
          // One handler for the whole drawing: whatever has a key lights up with what belongs to it.
          {...(thumb ? {} : handlers)}
        >
          {topo.rooms.map((r) => (
            <RoomFrame key={r.id} room={r} dim={highlighting && key !== `room:${r.id}`} />
          ))}
          <g fill="none" strokeLinecap="round">
            {topo.edges.map((e) => (
              <g
                key={e.id}
                data-part={e.id}
                className={`transition-opacity duration-300 ${shade(e, e.id)}`}
              >
                {/* A wider invisible stroke, so thin lines are easy to point at. */}
                <path d={softPath(e.d)} stroke="transparent" strokeWidth={10} />
                {/* Only straight risers and drops carry several kinds: sideways is enough. */}
                {strandsOf(e, e.width ?? 1.5).map((s) => (
                  <path
                    key={s.tone}
                    d={softPath(e.d)}
                    transform={s.offset ? `translate(${s.offset} 0)` : undefined}
                    className={`${STROKE[s.tone]} ${strandShade(e)(s.tone)}`}
                    strokeWidth={s.width}
                    strokeDasharray={dash(e)}
                  />
                ))}
                {flows(e, e.id) &&
                  flowing(e, e.id).map((s) => (
                    <path
                      key={`flow-${s.tone}`}
                      d={softPath(e.d)}
                      transform={s.offset ? `translate(${s.offset} 0)` : undefined}
                      className={`cable-flow ${s.back ? 'cable-flow-back' : ''} ${STROKE[s.tone]}`}
                    />
                  ))}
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
            <Part key={l.id} id={l.id} label={l.label} open={open}>
              <Lane lane={l} className={shade(l, l.id)} strandShade={strandShade(l)}>
                {flows(l, l.id) &&
                  flowing(l, l.id).map((s) => (
                    <path
                      key={s.tone}
                      d={`M${l.x1} ${l.y + s.offset} H${l.x2}`}
                      className={`cable-flow ${s.back ? 'cable-flow-back' : ''} ${STROKE[s.tone]}`}
                    />
                  ))}
              </Lane>
            </Part>
          ))}
          {topo.junctions.map((j, i) => (
            <g
              key={i}
              data-part={j.edge}
              className={`transition-opacity duration-300 ${shade(j, j.edge)}`}
            >
              <Mark part={j} x={j.x} y={j.y} r={trafficOf(j).length > 1 && !j.failed ? 4 : 3} />
            </g>
          ))}

          {topo.rooms.map((r) => (
            <RoomLabel key={r.id} room={r} dim={highlighting && key !== `room:${r.id}`} />
          ))}
          {topo.boxes.map((b) => (
            <Part
              key={b.id}
              id={b.h > 0 ? b.id : ''}
              label={boxLabel(b)}
              open={open}
              choose={choose}
            >
              <Box
                box={b}
                className={shade(b, b.id)}
                partShade={partShade(b.id)}
                cellShade={(i) =>
                  reach?.lit.has(b.id) && !reach.lit.has(`cell:${i}`) ? UNLIT : ''
                }
                pointed={key === b.id}
                works={works}
                lit={!topo.failure}
              />
            </Part>
          ))}
          {topo.nodes.map((n) => (
            <Part key={n.id} id={n.id} label={n.title} open={open} choose={choose}>
              <Node
                node={n}
                className={nodeShade(n)}
                shade={(p, id) => innerShade(p, id, n.id)}
                diskShade={partShade(n.id)}
                tileShade={(x) =>
                  reach?.lit.has(n.id) && !reach.lit.has(`tile:${x}`) ? UNLIT : ''
                }
                mark={(reach?.lit.has(n.id) && reach.beads) || null}
                pointed={key === n.id}
                works={works}
                lit={!topo.failure}
              />
            </Part>
          ))}
          {spots.map((s) => (
            <Sign
              key={s.key}
              spot={s}
              open={open}
              className={reach && !reach.lit.has(s.part) ? UNLIT : ''}
            />
          ))}
        </svg>,
      )}
      {tip && says && !card && (
        <PointerTip key={`${tip.key} ${tip.sign}`} says={says} x={tip.x} y={tip.y} />
      )}
      {card && <PartCard key={card.key} part={card} onClose={closeCard} />}
      {!thumb && (
        <figcaption
          // In the large window the drawing fills the screen: below it, nobody would see what fails.
          className={`flex flex-col gap-1.5 text-[11px] text-slate-600 dark:text-slate-400 ${layoutWidth && !thumb ? 'order-first' : ''}`}
          style={zoom !== 1 ? { zoom } : undefined}
        >
          <span>{topo.caption}</span>
          {signed && (
            <SignLegend
              spots={spots}
              shown={marks.shown}
              total={marks.total}
              live={live}
              lights={LIGHTS.filter((x) => lightsOf(topo).includes(x))}
            />
          )}
          <TrafficLegend traffic={topo.legend.map((l) => l.tone)} />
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

/** A dot in the colour of its traffic; a square with a stripe for each when there are several. */
function Mark({
  part,
  x,
  y,
  r,
}: {
  part: Carries & { tone: Tone; failed?: boolean };
  x: number;
  y: number;
  r: number;
}) {
  const all = trafficOf(part);
  if (part.failed || all.length < 2)
    return <circle cx={x} cy={y} r={r} className={FILL[tone(part)]} />;
  const h = (2 * r) / all.length;
  return all.map((t, i) => (
    <rect key={t} x={x - r} y={y - r + i * h} width={2 * r} height={h} className={FILL[t]} />
  ));
}

/** The states the lights in the drawing show. */
const lightsOf = (topo: Topology): LightState[] =>
  [...topo.boxes, ...topo.nodes, ...topo.nodes.flatMap((n) => n.tiles ?? [])].flatMap(
    (x) => x.light?.state ?? [],
  );

const LIGHT: Record<LightState, string> = {
  up: 'fill-emerald-500',
  partly: 'fill-amber-500',
  down: 'fill-red-500',
  unread: 'fill-white stroke-slate-400 dark:fill-slate-900',
};

/** On a ring of the surface, so that it stands off the edge it is on. */
function Lamp({ light: { x, y, state } }: { light: Light }) {
  return (
    <g>
      <circle cx={x} cy={y} r={5} className="fill-white dark:fill-slate-900" />
      {state === 'down' && <circle cx={x} cy={y} r={3.25} className="lamp-down fill-red-500" />}
      <circle cx={x} cy={y} r={3.25} className={LIGHT[state]} />
    </g>
  );
}

/** A port or a disk: in the colour of its traffic, a stripe for each; an empty one is a frame. */
function Slot({
  part: p,
  className,
  disk = false,
  works = null,
}: {
  part: FrontPart;
  className: string;
  disk?: boolean;
  /** Its place in the row: it blinks when it has something to do, each in its own time. */
  works?: number | null;
}) {
  const handle = handleY(p, disk);
  const all = trafficOf(p);
  const h = p.h / all.length;
  return (
    <g
      {...(p.key && { 'data-part': p.key })}
      className={`transition-opacity duration-300 ${className}`}
    >
      {!p.key && <title>{p.about}</title>}
      <g
        className={works !== null && !p.failed ? 'part-works' : undefined}
        style={works !== null ? { animationDelay: `${-((works * 370) % 1300)}ms` } : undefined}
      >
        {p.free || p.failed || all.length < 2 ? (
          <rect
            x={p.x}
            y={p.y}
            width={p.w}
            height={p.h}
            rx={1}
            className={
              p.free
                ? 'fill-white stroke-slate-300 dark:fill-slate-900 dark:stroke-slate-600'
                : tone(p) === 'muted'
                  ? 'fill-slate-400 dark:fill-slate-500'
                  : FILL[tone(p)]
            }
            strokeWidth={p.free ? 0.75 : 0}
          />
        ) : (
          all.map((t, i) => (
            <rect key={t} x={p.x} y={p.y + i * h} width={p.w} height={h} className={FILL[t]} />
          ))
        )}
        {handle !== null && !p.free && (
          <line
            x1={p.x + 1.5}
            x2={p.x + p.w - 1.5}
            y1={handle}
            y2={handle}
            className="stroke-white dark:stroke-slate-900"
            strokeWidth={0.9}
          />
        )}
      </g>
    </g>
  );
}

/** The strip along the bottom of a device, with its ports or disks. */
function FrontStrip({
  front: f,
  failed,
  shade,
  works,
  disks = false,
}: {
  disks?: boolean;
  /** Whether it is at work: then it blinks. */
  works: (part: FrontPart) => boolean;
  front: Front;
  failed?: boolean | undefined;
  shade: (part: FrontPart) => string;
}) {
  return (
    <>
      <path
        d={`M${f.x + 0.6} ${f.y} H${f.x + f.w - 0.6} V${f.y + f.h - 3} Q${f.x + f.w - 0.6} ${f.y + f.h - 0.6} ${f.x + f.w - 3} ${f.y + f.h - 0.6} H${f.x + 3} Q${f.x + 0.6} ${f.y + f.h - 0.6} ${f.x + 0.6} ${f.y + f.h - 3} Z`}
        className={
          failed ? 'fill-red-100 dark:fill-red-950' : 'fill-slate-100 dark:fill-slate-800/70'
        }
      />
      {f.parts.map((p, i) => (
        <Slot key={i} part={p} className={shade(p)} disk={disks} works={works(p) ? i : null} />
      ))}
    </>
  );
}

/** How full a storage is, with a mark up to where it is safe. */
function Bar({
  box: b,
  grow,
  x,
  y,
  w,
  h,
}: {
  box: TopoBox;
  /** Fills up once, when its storage is pointed at. */
  grow: boolean;
  x: number;
  y: number;
  w: number;
  h: number;
}) {
  const f = b.fill!;
  return (
    <g>
      <rect
        x={x}
        y={y}
        width={w}
        height={h}
        rx={1.5}
        className="fill-slate-200 dark:fill-slate-700"
      />
      <rect
        x={x}
        y={y}
        width={w * f.share}
        height={h}
        rx={1.5}
        className={`${FILL[tone(b)]} ${f.planned ? 'opacity-55' : ''} ${grow ? 'fill-up' : ''}`}
      />
      {f.limit !== undefined && (
        <rect x={x + w * f.limit - 0.5} y={y - 1} width={1} height={h + 1} className={TEXT} />
      )}
    </g>
  );
}

const ROOM_FILL = {
  normal: 'fill-white dark:fill-slate-900',
  failed: 'fill-red-50 dark:fill-red-950',
};

type Open = ((target: Target) => void) | null;
type Choose = (part: string, key: string, label: string, target: Target | null, el: Element) => void; // prettier-ignore

/** A part that leads to its setting. */
function Part({
  id,
  label,
  open,
  choose,
  children,
}: {
  id: string;
  label: string;
  open: Open;
  /** Opens the card with the name, for what can have one. */
  choose?: Choose;
  children: ReactNode;
}) {
  const { config } = useShown();
  const t = useT().engine.topology.signs;
  const target = targetOf(id, config);
  const key = choose ? nameKeyOf(id, config) : null;
  // The servers of a cluster that runs have their names: another one is a change to them.
  const nameable = key !== null && !(config.meta.running && key.startsWith('server-'));
  if (!open || (!target && !nameable)) return children;
  return (
    <a
      href={target ? toHash({ view: 'wizard', step: target.step }) : '#'}
      aria-label={nameable ? t.openOrName(label) : t.open(label)}
      className="group cursor-pointer outline-none"
      onClick={(e) => {
        e.preventDefault();
        if (nameable) choose!(id, key, label, target, e.currentTarget);
        else if (target) open(target);
      }}
    >
      {children}
    </a>
  );
}
/** The outline of a part under the pointer or with the focus; no colour that means something. */
const ACTIVE =
  'group-hover:stroke-slate-900 group-focus-visible:stroke-slate-900 group-focus-visible:stroke-[3px] dark:group-hover:stroke-white dark:group-focus-visible:stroke-white';

/** Findings or what was down, on the part they are about. */
function Sign({ spot, open, className }: { spot: Spot; open: Open; className: string }) {
  const t = useT().engine.topology.signs;
  const text = `${t[spot.kind]}: ${spot.texts.join(' · ')}`;
  return (
    <a
      href={spot.target ? toHash({ view: 'wizard', step: spot.target.step }) : undefined}
      aria-label={text}
      data-part={spot.part}
      data-sign={text}
      className={`group cursor-pointer outline-none transition-opacity duration-300 ${className}`}
      onClick={(e) => {
        e.preventDefault();
        if (spot.target) open?.(spot.target);
      }}
    >
      <SignMark kind={spot.kind} x={spot.x} y={spot.y} />
      <circle
        cx={spot.x}
        cy={spot.y}
        r={9}
        className={`fill-transparent stroke-transparent ${ACTIVE}`}
      />
    </a>
  );
}

/** What the signs mean, and what the last read says about the servers. */
function SignLegend({
  spots,
  shown,
  total,
  live,
  lights,
}: {
  spots: readonly Spot[];
  shown: number;
  total: number;
  live: LiveState | null;
  lights: readonly LightState[];
}) {
  const t = useT().engine.topology;
  const dates = useDateLocale();
  const kinds = (['critical', 'warning', 'down', 'noCable'] satisfies SignKind[]).filter((k) =>
    spots.some((s) => s.kind === k),
  );
  const l = t.live;
  const at = live && new Date(live.readAt).toLocaleString(dates, { dateStyle: 'medium', timeStyle: 'short' }); // prettier-ignore
  const missing = useNotThere();
  const away = [...missing.bridges, ...missing.storages];
  const wrong = live && [
    ...(live.servers ? [l.servers(live.servers)] : []),
    ...(live.links ? [l.links(live.links)] : []),
    ...(live.storages ? [l.storages(live.storages)] : []),
  ];
  return (
    <>
      {live && at && wrong && (
        <span>
          {wrong.length > 0 ? l.some(at, wrong.join(', ')) : l.allUp(at)}
          {live.unread.length > 0 && ` ${l.unread(live.unread.join(', '))}`}
          {away.length > 0 && (
            <span className="font-medium text-amber-800 dark:text-amber-300">
              {' '}
              {l.notThere(away.join(', '))}
            </span>
          )}
        </span>
      )}
      {lights.length > 0 && (
        <span className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <span className="font-medium">{t.front.lights.label}:</span>
          {lights.map((x) => (
            <span key={x} className="inline-flex items-center gap-1">
              <svg width="10" height="10" aria-hidden>
                <Lamp light={{ x: 5, y: 5, state: x }} />
              </svg>
              {t.front.lights[x]}
            </span>
          ))}
        </span>
      )}
      {kinds.length > 0 && (
        <span className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <span className="font-medium">{t.signs.label}:</span>
          {kinds.map((k) => (
            <span key={k} className="inline-flex items-center gap-1">
              <svg width="16" height="16" aria-hidden>
                <SignMark kind={k} />
              </svg>
              {t.signs[k]}
            </span>
          ))}
          {total > 0 && <span>{t.signs.shown(shown, total)}</span>}
        </span>
      )}
    </>
  );
}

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
  const label = fit(r.label, r.w - 20, 5.6);
  return (
    <g
      data-part={`room:${r.id}`}
      className={`transition-opacity duration-300 ${dim ? 'opacity-40' : ''}`}
    >
      <rect
        x={r.x + 5}
        y={r.y + 3}
        width={label.length * 5.7 + 10}
        height={14}
        rx={3}
        className={r.failed ? ROOM_FILL.failed : ROOM_FILL.normal}
      />
      <text
        x={r.x + 10}
        y={r.y + 13}
        className={`text-[10.5px] font-semibold ${
          r.failed ? 'fill-red-700 dark:fill-red-300' : SUBTEXT
        }`}
      >
        {label}
      </text>
    </g>
  );
}

function Box({
  box: b,
  className,
  partShade,
  cellShade,
  pointed,
  works,
  lit,
}: {
  box: TopoBox;
  className: string;
  partShade: (part: FrontPart) => string;
  /** Of a part under one server. */
  cellShade: (cell: number) => string;
  /** Under the pointer, or its card is open. */
  pointed: boolean;
  works: (part: FrontPart) => boolean;
  /** With its light: not while a failure is simulated. */
  lit: boolean;
}) {
  const lamp = lit && b.light && <Lamp light={b.light} />;
  if (b.h === 0) {
    const wide = Math.min(b.w, b.title.length * 5.4 + 20);
    return (
      <g data-part={b.id} className={`transition-opacity duration-300 ${className}`}>
        <rect
          x={b.x + (b.w - wide) / 2}
          y={b.y - 4}
          width={wide}
          height={20}
          rx={3}
          className={pointed ? TINT[b.tone] : 'fill-transparent'}
        />
        <text
          x={b.x + b.w / 2}
          y={b.y + 10}
          textAnchor="middle"
          className={`text-[11px] font-medium ${b.failed ? 'fill-red-600 dark:fill-red-400' : b.tone === 'muted' ? SUBTEXT : FILL[b.tone]}`}
        >
          {b.title}
        </text>
      </g>
    );
  }
  if (b.cells)
    return (
      <>
        <Ground box={b} />
        <g data-part={b.id} className={`transition-opacity duration-300 ${className}`}>
          <Halo box={b} on={pointed} tone={tone(b)} />
          <CellBox box={b} shade={cellShade} pointed={pointed} />
          {lamp}
        </g>
      </>
    );
  const small = b.h < 40;
  const line = textLines(b);
  return (
    <>
      <Ground box={b} />
      <g data-part={b.id} className={`transition-opacity duration-300 ${className}`}>
        <Halo box={b} on={pointed} tone={tone(b)} />
        <rect
          x={b.x}
          y={b.y}
          width={b.w}
          height={b.h}
          rx={4}
          className={`${TINT[tone(b)]} ${STROKE[tone(b)]} ${ACTIVE}`}
          strokeWidth={b.failed ? 2 : 1.25}
          strokeDasharray={dash(b)}
        />
        {b.front && (
          <FrontStrip front={b.front} failed={b.failed} shade={partShade} works={works} />
        )}
        {b.fill && <Bar box={b} grow={pointed} x={b.x + 1} y={b.y + b.h - 5} w={b.w - 2} h={4} />}
        {b.glyph && (
          <path
            d={b.glyph.d}
            transform={`translate(${b.glyph.x} ${b.glyph.y})`}
            className={`fill-none ${STROKE[tone(b)]}`}
            strokeWidth={1.2}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        )}
        {lamp}
        <text
          x={b.x + b.w / 2}
          y={b.y + line.title}
          textAnchor="middle"
          className={`${TEXT} ${small ? 'text-[11px]' : 'text-[12px]'} font-semibold`}
        >
          {fit(b.title, b.w - 12, small ? 5.8 : 6.4)}
        </text>
        {b.sub && (
          <text
            x={b.x + b.w / 2}
            y={b.y + line.sub}
            textAnchor="middle"
            className={`${SUBTEXT} text-[10.5px]`}
          >
            {fitList(b.sub, b.w - 12, 5.6, ' · ')}
          </text>
        )}
      </g>
    </>
  );
}

/** A ground of its own: no cable behind a box shows through its text. */
const Ground = ({ box: b }: { box: { x: number; y: number; w: number; h: number } }) => (
  <rect
    x={b.x}
    y={b.y}
    width={b.w}
    height={b.h}
    rx={4}
    className="fill-white dark:fill-slate-900"
  />
);

/** Around what is pointed at, in its own colour. */
const Halo = ({
  box: b,
  on,
  tone: t,
}: {
  box: { x: number; y: number; w: number; h: number };
  on: boolean;
  tone: Tone;
}) =>
  // prettier-ignore
  <rect
    x={b.x - 2.5}
    y={b.y - 2.5}
    width={b.w + 5}
    height={b.h + 5}
    rx={6.5}
    fill="none"
    strokeWidth={5}
    className={`${STROKE[t]} pointer-events-none transition-opacity duration-300 ${on ? 'opacity-30' : 'opacity-0'}`}
  />;

/** A box with a part under every server (Ceph: the OSDs of each), then its title. */
function CellBox({
  box: b,
  shade,
  pointed,
}: {
  box: TopoBox;
  shade: (cell: number) => string;
  pointed: boolean;
}) {
  const barW = b.w - 32 - (b.fill?.text.length ?? 0) * 5;
  return (
    <g>
      <rect
        x={b.x}
        y={b.y}
        width={b.w}
        height={b.h}
        rx={4}
        className={`${TINT[b.tone]} ${STROKE[b.tone]} ${ACTIVE}`}
        strokeWidth={1.25}
        strokeDasharray={b.dashed ? '5 4' : undefined}
      />
      {b.cells!.map((c, i) => (
        <g
          key={i}
          data-part={`cell:${i}`}
          className={`transition-opacity duration-300 ${shade(i)}`}
        >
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
            className={`${c.failed ? 'fill-red-600 font-semibold dark:fill-red-400' : TEXT} font-mono text-[11px]`}
          >
            {fit(c.text, c.w - 8, 6.4)}
          </text>
        </g>
      ))}
      <text x={b.x + 12} y={b.y + 46} className={`${TEXT} text-[12px] font-semibold`}>
        {fit(b.title, b.w - 24, 6.6)}
      </text>
      {b.sub && (
        <text x={b.x + 12} y={b.y + 60} className={`${SUBTEXT} text-[11px]`}>
          {fitList(b.sub, b.w - 24, 5.7, ' · ')}
        </text>
      )}
      {b.fill && (
        <>
          <Bar box={b} grow={pointed} x={b.x + 12} y={b.y + 68} w={barW} h={5} />
          <text x={b.x + 20 + barW} y={b.y + 74} className={`${TEXT} text-[11px]`}>
            {b.fill.text}
          </text>
        </>
      )}
    </g>
  );
}

/** An uplink lane: its label on the left, then the line the drops and risers meet. */
function Lane({
  lane: l,
  className,
  strandShade,
  children,
}: {
  lane: TopoLane;
  className: string;
  /** What runs along it. */
  children: ReactNode;
  strandShade: (tone: Tone) => string;
}) {
  return (
    <g data-part={l.id} className={`transition-opacity duration-300 ${className}`}>
      <rect x={16} y={l.y - 12} width={l.x2 - 16} height={24} fill="transparent" />
      {strandsOf(l, 2.5).map((s) => (
        <line
          key={s.tone}
          x1={l.x1}
          y1={l.y + s.offset}
          x2={l.x2}
          y2={l.y + s.offset}
          className={`${STROKE[s.tone]} ${strandShade(s.tone)}`}
          strokeWidth={s.width}
          strokeLinecap="round"
          strokeDasharray={dash(l)}
        />
      ))}
      {children}
      <Mark part={l} x={20} y={l.y - (l.detail ? 4 : 0)} r={3.5} />
      <text
        x={16 + 12}
        y={l.y - (l.detail ? 1 : -3)}
        className={`${TEXT} font-mono text-[11px] font-semibold group-hover:underline group-focus-visible:underline`}
      >
        {fitList(l.label, (l.labelEnd ?? l.x1) - 34, 6.6)}
      </text>
      {l.detail && (
        <text
          x={16 + 12}
          y={l.y + 11}
          className={`${l.failed ? 'fill-red-600 font-semibold dark:fill-red-400' : SUBTEXT} text-[10.5px]`}
        >
          {fitList(l.detail, (l.labelEnd ?? l.x1) - 34, 5.4)}
        </text>
      )}
      {l.detail2 && (
        <text
          x={16 + 12}
          y={l.y + 21}
          className={`${l.failed ? 'fill-red-600 font-semibold dark:fill-red-400' : SUBTEXT} text-[10.5px]`}
        >
          {fitList(l.detail2, (l.labelEnd ?? l.x1) - 34, 5.4)}
        </text>
      )}
    </g>
  );
}

function Node({
  node: n,
  className,
  shade,
  diskShade,
  tileShade,
  mark,
  pointed,
  works,
  lit,
}: {
  node: TopoNode;
  className: string;
  /** Of one of its ports, or the line about it. */
  shade: (part: TopoPort | TopoRow, id: string | undefined) => string;
  diskShade: (disk: FrontPart) => string;
  tileShade: (server: number) => string;
  /** The colour of what it takes part in, while that is pointed at. */
  mark: Tone | null;
  pointed: boolean;
  works: (part: FrontPart) => boolean;
  lit: boolean;
}) {
  return (
    <>
      <Ground box={n} />
      <g data-part={n.id} className={`transition-opacity duration-300 ${className}`}>
        <Halo box={n} on={pointed} tone={mark ?? 'muted'} />
        <rect
          x={n.x}
          y={n.y}
          width={n.w}
          height={n.h}
          rx={4}
          className={`${ACTIVE} ${
            n.failed
              ? 'fill-red-50 stroke-red-500 dark:fill-red-950/40 dark:stroke-red-400'
              : `fill-white dark:fill-slate-900 ${mark ? STROKE[mark] : 'stroke-slate-300 dark:stroke-slate-600'}`
          }`}
          strokeWidth={n.failed ? 2 : 1.25}
          strokeDasharray={dash(n)}
        />
        {n.front && (
          <FrontStrip front={n.front} failed={n.failed} shade={diskShade} works={works} disks />
        )}
        {lit && n.light && <Lamp light={n.light} />}
        {n.ports.map((p, i) => {
          // The name when it fits between its neighbours, else just a port in the lane's colour
          // (the rows of the card name every port anyway).
          const spacing = n.ports.length > 1 ? n.ports[1]!.x - n.ports[0]!.x : n.w;
          const full = p.label.length * 5.4 + 16;
          const named = full <= spacing - 3;
          const w = named ? full : 11;
          return (
            <g
              key={`${i} ${p.label}`}
              {...(p.link && { 'data-part': portKey(n.id, p.link) })}
              className={`transition-opacity duration-300 ${shade(p, p.link && portKey(n.id, p.link))}`}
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
              <Mark
                part={p}
                x={named ? p.x - w / 2 + 6 : p.x}
                y={n.y - 0.5 + (named ? 0 : 0.5)}
                r={2.5}
              />
              {named && (
                <text
                  x={p.x + 3}
                  y={n.y + 3}
                  textAnchor="middle"
                  className={`${TEXT} font-mono text-[10px] font-semibold`}
                >
                  {p.label}
                </text>
              )}
            </g>
          );
        })}
        <text x={n.x + 10} y={n.y + 24} className={`${TEXT} text-[13px] font-semibold`}>
          {n.title}
        </text>
        <text
          x={n.stacked ? n.x + 10 : n.x + n.w - 10}
          y={n.y + (n.stacked ? 37 : 24)}
          textAnchor={n.stacked ? 'start' : 'end'}
          className={`${n.failed ? 'fill-red-600 font-semibold dark:fill-red-400' : SUBTEXT} font-mono text-[10.5px]`}
        >
          {n.sub}
        </text>
        {n.tiles?.map((tile) => (
          <g
            key={tile.node}
            data-part={`tile:${tile.node}`}
            className={`transition-opacity duration-300 ${tileShade(tile.node)}`}
          >
            <rect
              x={tile.x}
              y={tile.y}
              width={tile.w}
              height={tile.h}
              rx={3}
              className={
                tile.failed
                  ? 'fill-red-50 stroke-red-500 dark:fill-red-950/60 dark:stroke-red-400'
                  : 'fill-slate-50 stroke-slate-300 dark:fill-slate-950 dark:stroke-slate-700'
              }
              strokeWidth={tile.failed ? 1.5 : 1}
              strokeDasharray={dash(tile)}
            />
            <text x={tile.x + 7} y={tile.y + 13} className={`${TEXT} text-[11px] font-semibold`}>
              {tile.title}
            </text>
            <text
              x={tile.x + 7}
              y={tile.y + 24}
              className={`${tile.failed ? 'fill-red-600 dark:fill-red-400' : SUBTEXT} font-mono text-[10px]`}
            >
              {fit(tile.sub, tile.w - 12, 6.1)}
            </text>
            {tile.disks.map((p, i) => (
              <Slot key={i} part={p} className={diskShade(p)} disk works={works(p) ? i : null} />
            ))}
            {lit && tile.light && <Lamp light={tile.light} />}
          </g>
        ))}
        {n.facts.map((f, i) => (
          <text key={f} x={n.x + 10} y={cardLineY(n, i)} className={`${SUBTEXT} text-[11px]`}>
            {fitList(f, n.w - 18, 5.6, ' · ')}
          </text>
        ))}
        {n.rows.map((r, i) => {
          const y = cardLineY(n, n.facts.length + i);
          const labelW = r.label.length * 6.6 + 8;
          return (
            <g
              key={i}
              {...(r.link && { 'data-part': portKey(n.id, r.link) })}
              className={`transition-opacity duration-300 ${shade(r, r.link && portKey(n.id, r.link))}`}
            >
              <rect x={n.x + 4} y={y - 11} width={n.w - 8} height={ROW_H} fill="transparent" />
              <Mark part={r} x={n.x + 13} y={y - 3} r={3.5} />
              <text
                x={n.x + 22}
                y={y}
                className={`${r.failed ? 'fill-red-600 dark:fill-red-400' : TEXT} font-mono text-[11px]`}
              >
                {fit(r.label, n.w - 28, 6.6)}
              </text>
              {n.w - 30 - labelW >= 28 && (
                <text x={n.x + 22 + labelW} y={y} className={`${SUBTEXT} text-[10.5px]`}>
                  {fitList(r.detail, n.w - 30 - labelW, 5.3)}
                </text>
              )}
            </g>
          );
        })}
      </g>
    </>
  );
}

const SEVERITY_ICON: Record<Severity, { icon: typeof Info; className: string }> = {
  critical: { icon: CircleAlert, className: 'text-red-600 dark:text-red-400' },
  warning: { icon: TriangleAlert, className: 'text-amber-600 dark:text-amber-400' },
  info: { icon: Info, className: 'text-blue-600 dark:text-blue-400' },
};

/** What the simulated switch failure does: the verdict, then each effect, worst first. */
function FailureReport({ failure }: { failure: FailureSim }) {
  const t = useT().engine.topology.failure;
  const { config } = useShown();
  const repair = repairFor(config, failure.scenario);
  const ok = failure.verdict === 'ok';
  const box =
    failure.verdict === 'outage'
      ? 'border-red-300 bg-red-50 dark:border-red-900 dark:bg-red-950/40'
      : ok
        ? 'border-emerald-300 bg-emerald-50 dark:border-emerald-900 dark:bg-emerald-950/40'
        : failure.verdict === 'degraded'
          ? // Milder than an interruption: everything goes on.
            'border-blue-300 bg-blue-50 dark:border-blue-900 dark:bg-blue-950/40'
          : 'border-amber-300 bg-amber-50 dark:border-amber-900 dark:bg-amber-950/40';
  const Head = ok ? CircleCheck : failure.verdict === 'outage' ? CircleAlert : TriangleAlert;
  return (
    <div className={`rounded-lg border px-3 py-2 text-xs ${box}`}>
      <p className="flex items-center gap-1.5 font-semibold text-slate-900 dark:text-slate-100">
        <Head className="h-3.5 w-3.5 shrink-0" aria-hidden />
        {failure.everything
          ? t.verdictAll
          : failure.unknown && failure.verdict === 'partly'
            ? t.verdictUnknown
            : t.verdict[failure.verdict]}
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
      {/* The design knows no guests; the last read does. */}
      {failure.scenario.kind === 'server' && config.meta.running && (
        <div className="mt-2 border-t border-slate-300 pt-2 dark:border-slate-700">
          <ServerLoss node={failure.scenario.node} />
        </div>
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
