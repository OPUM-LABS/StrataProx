// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { TriangleAlert } from 'lucide-react';
import { useEffect, useRef, useState, type CSSProperties, type PointerEvent as Press } from 'react';
import {
  cableName,
  frontOf,
  inTwoLines,
  type FacePort,
  type Plugged,
  type SwitchFace,
} from '../../engine/switchFaces.ts';
import { SPEED_COLOR } from '../../engine/speedColors.ts';
import { freePortKey, onlyVlans, vlanMarks, type PortVlans } from '../../engine/portVlans.ts';
import { useT } from '../../i18n/index.ts';
import { isBlocked, misfitOf, plugName } from '../../engine/plugs.ts';
import { NIC_SPEED_LABEL } from '../../model/derive.ts';
import { RollText } from '../ui/RollText.tsx';
import { PlugMark } from '../ui/PlugMark.tsx';
import { lights, LIT } from './lightCables.ts';
import { vlanWords } from './vlanWords.ts';

/** Pixels before a press becomes a drag. */
const DRAG_FROM = 5;

/** How a port is chosen: alone, one more or less, or all from the last one to this one. */
export type Choice = 'only' | 'toggle' | 'range';

/** The port of another switch a cable is held over. */
export interface Away {
  /** The cables, the one that is held first. */
  keys: string[];
  /** null = over none. */
  over: { face: string; port: number } | null;
  x: number;
  y: number;
}

/** So near to the edge of the window the page scrolls along. */
const EDGE = 90;

const choiceOf = (e: { metaKey: boolean; ctrlKey: boolean; shiftKey: boolean }): Choice =>
  e.shiftKey ? 'range' : e.metaKey || e.ctrlKey ? 'toggle' : 'only';

/**
 * The front of a switch: the odd ports above, the even ones below. A cable is dragged to another
 * port, also of another switch, or moved with the arrow keys, and those chosen with it come along; a
 * click opens what can be said about the port. Below in a port stand its VLANs. A frame around several, drawn from a free port or the edge, chooses them.
 */
export function SwitchFront({
  face,
  chosen,
  several,
  onChoose,
  onFrame,
  onMove,
  onAway,
  onDropAway,
  target,
  vlans,
  colorOf,
  only,
  onLeave,
}: {
  face: SwitchFace;
  /** Numbers of the ports. */
  chosen: readonly number[];
  /** Each click chooses one more, and every drag draws a frame. */
  several: boolean;
  onChoose: (port: number, how: Choice) => void;
  /** `add`: to those that are chosen already. */
  onFrame: (ports: number[], add: boolean) => void;
  /** The cables in these ports go so many ports further. */
  onMove: (ports: number[], by: number) => void;
  /** A cable is held away from this switch; null = no more. */
  onAway: (away: Away | null) => void;
  onDropAway: (away: Away) => void;
  /** Something from another switch is held over this port. */
  target: { port: number; fits: boolean } | null;
  /** By cable. */
  vlans: ReadonlyMap<string, PortVlans>;
  colorOf: (vlan: string) => string;
  /** Only ports with one of these VLANs stay bright; empty = all of them. */
  only: ReadonlySet<string>;
  /** Escape. */
  onLeave: () => void;
}) {
  const T = useT();
  const s = T.wizard.faces;
  const speed = (p: FacePort) => T.common.num(NIC_SPEED_LABEL[p.speed]);
  const root = useRef<HTMLDivElement>(null);
  const [held, setHeld] = useState<{ from: number[]; to: number[] } | null>(null);
  const [frame, setFrame] = useState<{ box: CSSProperties; ports: number[]; add: boolean } | null>(
    null,
  );
  const stopDrag = useRef<(() => void) | null>(null);
  /** The click at the end of a drag is none. */
  const dragged = useRef(false);
  useEffect(() => () => stopDrag.current?.(), []);

  /** The cables that go with the one in this port. */
  const together = (port: FacePort): number[] =>
    chosen.includes(port.number)
      ? face.ports.filter((p) => p.cable && chosen.includes(p.number)).map((p) => p.number)
      : [port.number];
  const fits = (from: readonly number[], by: number) =>
    from.every((n) => face.ports[n - 1 + by] !== undefined);
  /** One of the plugs does not go into the port it would be in. */
  const blocked = (from: readonly number[], by: number) =>
    from.some((n) => isBlocked(misfitOf(face.ports[n - 1]!.cable, face.ports[n - 1 + by]!)));

  /** Follows the pointer until it is let go; `drop` only when it went further than a click. */
  const follow = (
    down: Press<HTMLElement>,
    { move, drop, scrolls }: { move: (e: PointerEvent) => void; drop: () => void; scrolls?: boolean }, // prettier-ignore
  ) => {
    let at: PointerEvent | null = null;
    /** Another switch may be further up or down. */
    const scrolling = window.setInterval(() => {
      if (!at || !scrolls || !dragged.current) return;
      const by = at.clientY < EDGE + 60 ? -14 : at.clientY > window.innerHeight - EDGE ? 14 : 0;
      if (by === 0) return;
      window.scrollBy({ top: by, behavior: 'instant' });
      move(at);
    }, 16);
    const drag = (e: PointerEvent) => {
      const far = Math.hypot(e.clientX - down.clientX, e.clientY - down.clientY) >= DRAG_FROM;
      if (!dragged.current && !far) return;
      dragged.current = true;
      at = e;
      e.preventDefault();
      move(e);
    };
    const stop = () => {
      window.removeEventListener('pointermove', drag);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', stop);
      window.removeEventListener('keydown', escape, true);
      window.clearInterval(scrolling);
      stopDrag.current = null;
      setHeld(null);
      onAway(null);
      setFrame(null);
    };
    const escape = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      // Only the drag: what is chosen stays.
      e.stopPropagation();
      stop();
    };
    const up = () => {
      stop();
      if (dragged.current) drop();
    };
    stopDrag.current = stop;
    window.addEventListener('pointermove', drag);
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', stop);
    window.addEventListener('keydown', escape, true);
  };

  const moveCable = (port: FacePort, down: Press<HTMLElement>) => {
    const from = together(port);
    const keyIn = (n: number) => face.ports[n - 1]!.cable!.key;
    const keys = [port.number, ...from.filter((n) => n !== port.number)].map(keyIn);
    let by = 0;
    let away: Away | null = null;
    follow(down, {
      scrolls: true,
      move: (e) => {
        const el = document
          .elementsFromPoint(e.clientX, e.clientY)
          .find((x): x is HTMLElement => x instanceof HTMLElement && x.dataset.port !== undefined);
        const front = el?.closest<HTMLElement>('[data-front-of]');
        const here = root.current!.getBoundingClientRect();
        const inside = e.clientX >= here.left && e.clientX <= here.right && e.clientY >= here.top && e.clientY <= here.bottom; // prettier-ignore
        const mine = front === root.current;
        by = el && mine ? Number(el.dataset.port) - port.number : 0;
        if (!fits(from, by)) by = 0;
        // Said at the pointer: it does not go in, or only with a module.
        const at = by === 0 ? null : port.number + by;
        const odd = at !== null && (blocked(from, by) || misfitOf(port.cable, face.ports[at - 1]!) !== null); // prettier-ignore
        if (by !== 0 && blocked(from, by)) by = 0;
        setHeld((now) =>
          now && (now.to[0] ?? 0) === (by === 0 ? 0 : from[0]! + by)
            ? now
            : { from, to: by === 0 ? [] : from.map((n) => n + by) },
        );
        away =
          inside && !odd
            ? null
            : {
                keys,
                over: el && front && (!mine || odd) ? { face: front.dataset.frontOf!, port: Number(el.dataset.port) } : null, // prettier-ignore
                x: e.clientX,
                y: e.clientY,
              };
        onAway(away);
      },
      drop: () => {
        if (away?.over && away.over.face !== face.id) onDropAway(away);
        else if (by !== 0) onMove(from, by);
        // It stays, and the reason is said.
        else if (away?.over) onDropAway(away);
      },
    });
  };

  const drawFrame = (down: Press<HTMLElement>) => {
    const add = several || choiceOf(down) !== 'only';
    let ports: number[] = [];
    follow(down, {
      move: (e) => {
        const [x0, x1] = [down.clientX, e.clientX].sort((a, b) => a - b) as [number, number];
        const [y0, y1] = [down.clientY, e.clientY].sort((a, b) => a - b) as [number, number];
        ports = [...root.current!.querySelectorAll<HTMLElement>('[data-port]')]
          .filter((el) => {
            const r = el.getBoundingClientRect();
            return r.left < x1 && r.right > x0 && r.top < y1 && r.bottom > y0;
          })
          .map((el) => Number(el.dataset.port));
        const r = root.current!.getBoundingClientRect();
        const { clientLeft: bx, clientTop: by } = root.current!;
        // It ends at the edge of the switch.
        const [left, right] = [Math.max(x0, r.left), Math.min(x1, r.right)];
        const [top, bottom] = [Math.max(y0, r.top), Math.min(y1, r.bottom)];
        setFrame({
          box: { left: left - r.left - bx, top: top - r.top - by, width: right - left, height: bottom - top }, // prettier-ignore
          ports,
          add,
        });
      },
      drop: () => onFrame(ports, add),
    });
  };

  const press = (down: Press<HTMLElement>) => {
    dragged.current = false;
    // A finger scrolls the page: there, the card of the port does it.
    if (down.pointerType === 'touch' || down.button !== 0) return;
    const el = (down.target as HTMLElement).closest<HTMLElement>('[data-port]');
    const port = el && face.ports[Number(el.dataset.port) - 1];
    // While several are chosen, a frame begins anywhere but on one of them.
    const holds = port?.cable && (!several || chosen.includes(port.number));
    if (holds && choiceOf(down) === 'only') moveCable(port, down);
    else drawFrame(down);
  };

  const blocks = frontOf(face);
  const named = blocks.some((b) => b.name);
  const columnCount = blocks.reduce((n, b) => n + b.columns.length, 0);
  return (
    <div
      ref={root}
      data-front-of={face.id}
      onPointerDown={press}
      onClick={(e) => {
        const beside = !(e.target as HTMLElement).closest('[data-port]');
        if (beside && !dragged.current && !several) onFrame([], false);
      }}
      onKeyDown={(e) => {
        if (e.key !== 'Escape' || (chosen.length === 0 && !several)) return;
        e.stopPropagation();
        onLeave();
      }}
      // The ports get narrower first; a wide switch scrolls then.
      style={{ minWidth: `${columnCount * 2.8 + blocks.length * 0.75 + 1}rem` }}
      className={`relative flex w-full items-end gap-3 rounded-sm border-2 border-slate-400 bg-slate-50 p-3 select-none dark:border-slate-600 dark:bg-slate-950 ${held ? 'cursor-grabbing' : ''}`}
    >
      {blocks.map(({ group, name, columns }) => (
        <div
          key={group}
          className="flex min-w-0 flex-col gap-1"
          // As wide as its ports, so that all ports of the switch are the same size.
          style={{ flex: `${columns.length} 1 0`, maxWidth: `${columns.length * 6.5}rem` }}
        >
          {named && (
            <p
              className="h-4 truncate font-mono text-[10px] text-slate-600 dark:text-slate-400"
              title={name}
            >
              {name}
            </p>
          )}
          <div className="flex gap-1">
            {columns.map((column) => (
              <div
                key={column[0]!.number}
                className={`flex min-w-0 flex-1 basis-0 flex-col gap-1 ${face.fromBelow ? 'justify-end' : ''}`}
              >
                {column.map((p) => {
                  const c = p.cable;
                  const all = vlans.get(c ? c.key : freePortKey(face.id, p.number));
                  const v = only.size > 0 ? onlyVlans(all, only) : all;
                  const dim = only.size > 0 && !v;
                  const aimed = target?.port === p.number ? target : null;
                  const marked = aimed
                    ? aimed.fits
                    : frame
                      ? frame.ports.includes(p.number) || (frame.add && chosen.includes(p.number))
                      : held
                        ? held.to.includes(p.number)
                        : chosen.includes(p.number);
                  return (
                    <button
                      key={p.number}
                      type="button"
                      data-port={p.number}
                      {...lights(c ? [c.key] : [])}
                      aria-pressed={chosen.includes(p.number)}
                      aria-haspopup="dialog"
                      aria-label={s.portAria(p.label, c ? cableName(c) : s.free)}
                      title={[p.label, `${speed(p)} ${plugName(p.plug, p.speed)}`, c && cableName(c), ...vlanWords(all, T)].filter(Boolean).join(' · ')} // prettier-ignore
                      onClick={(e) => {
                        // By keyboard (no detail) it was not dragged.
                        if (e.detail === 0 || !dragged.current) onChoose(p.number, choiceOf(e));
                      }}
                      onKeyDown={(e) => {
                        const step = arrow(face, p, e.key);
                        if (!step) return;
                        const go = (n: number) =>
                          root.current?.querySelector<HTMLElement>(`[data-port="${n}"]`)?.focus();
                        // The arrows go from port to port; with Shift the cable comes along.
                        if (!e.shiftKey || !c) {
                          e.preventDefault();
                          go(p.number + step);
                          return;
                        }
                        const from = together(p);
                        if (!fits(from, step) || blocked(from, step)) return;
                        e.preventDefault();
                        onMove(from, step);
                        go(p.number + step);
                      }}
                      style={
                        {
                          '--speed': SPEED_COLOR[p.speed].light,
                          '--speed-dark': SPEED_COLOR[p.speed].dark,
                        } as CSSProperties
                      }
                      className={`@container flex h-16 w-full min-w-0 flex-col items-start overflow-hidden rounded-xs border text-left leading-tight hover:border-accent-500 focus-visible:z-10 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-accent-500 ${LIT} ${
                        marked
                          ? 'border-accent-500 bg-accent-500/20'
                          : aimed
                            ? 'border-red-600 bg-red-500/15 dark:border-red-400'
                            : !c
                              ? 'border-slate-300 dark:border-slate-800'
                              : c.of === 'own'
                                ? 'border-dashed border-slate-400 bg-white dark:border-slate-500 dark:bg-slate-950'
                                : 'border-slate-400 bg-slate-200 dark:border-slate-600 dark:bg-slate-800'
                      } ${c && !several ? 'cursor-grab' : ''} ${(held?.from.includes(p.number) || dim) && !marked && !aimed ? (dim ? 'opacity-25' : 'opacity-40') : ''}`}
                    >
                      <span
                        aria-hidden
                        className="h-1 w-full shrink-0 bg-(--speed) dark:bg-(--speed-dark)"
                      />
                      <span className="flex w-full items-center justify-between gap-0.5 px-1 pt-0.5 font-mono text-[9px] text-slate-600 dark:text-slate-400">
                        <span>{p.short}</span>
                        <span className="flex items-center gap-0.5">
                          {(p.slow || p.misfit) && (
                            <TriangleAlert
                              className={`h-2.5 w-2.5 shrink-0 ${isBlocked(p.misfit) ? 'text-red-700 dark:text-red-400' : 'text-amber-700 dark:text-amber-400'}`}
                              aria-hidden
                            />
                          )}
                          {/* A narrow port has room for its number and speed, or a sign. */}
                          <PlugMark
                            plug={p.plug}
                            className="hidden h-[7px]! w-[9px]! @min-[3.25rem]:block"
                          />
                          <span
                            className={
                              p.slow || p.misfit ? 'hidden @min-[3.25rem]:inline' : undefined
                            }
                          >
                            {p.speed}
                          </span>
                        </span>
                      </span>
                      {c && <DeviceName cable={c} />}
                      {c?.port && (
                        <span className="flex w-full px-1 font-mono text-[10px]">
                          <RollText text={c.port} className="flex-1" />
                        </span>
                      )}
                      {v && <VlanMarks vlans={v} colorOf={colorOf} />}
                    </button>
                  );
                })}
              </div>
            ))}
          </div>
        </div>
      ))}
      {frame && (
        <div
          aria-hidden
          className="pointer-events-none absolute border border-accent-500 bg-accent-500/10"
          style={frame.box}
        />
      )}
    </div>
  );
}

/** Where an arrow key leads from this port, as they stand in the picture; 0 = nowhere. */
function arrow(face: SwitchFace, from: FacePort, key: string): number {
  const columns = frontOf(face).flatMap((b) => b.columns);
  const at = columns.findIndex((c) => c.some((p) => p.number === from.number));
  const row = columns[at]!.findIndex((p) => p.number === from.number);
  const to =
    key === 'ArrowLeft' || key === 'ArrowRight'
      ? columns[at + (key === 'ArrowLeft' ? -1 : 1)]
      : undefined;
  const next =
    key === 'ArrowUp' || key === 'ArrowDown'
      ? columns[at]![row + (key === 'ArrowUp' ? -1 : 1)]
      : (to?.[row] ?? to?.at(-1));
  return next ? next.number - from.number : 0;
}

/** The VLANs of a port: a square for each tagged one, and a line at the edge for the untagged one. */
export function VlanMarks({
  vlans,
  colorOf,
}: {
  vlans: PortVlans;
  colorOf: (vlan: string) => string;
}) {
  const { line, squares, more } = vlanMarks(vlans, colorOf);
  return (
    <span aria-hidden className="mt-auto flex w-full flex-col gap-0.5">
      {/* A few have room for their numbers; of more, the colours tell, and the legend names them. */}
      {vlans.tagged.length > 0 && vlans.tagged.length <= 2 && (
        <span className="flex w-full gap-1 overflow-hidden px-1 font-mono text-[9px] leading-[9px]">
          {vlans.tagged.map((n, i) => (
            <span key={n} className="flex items-center gap-0.5">
              <span className="h-1.5 w-1.5 rounded-[1px]" style={{ background: squares[i] }} />
              {n}
            </span>
          ))}
        </span>
      )}
      <span className={`h-1.5 gap-px px-1 ${vlans.tagged.length > 2 ? 'flex' : 'hidden'}`}>
        {squares.map((color, i) => (
          <span
            key={i}
            className="h-1.5 max-w-1.5 min-w-0 flex-1 rounded-[1px]"
            style={{ background: color }}
          />
        ))}
        {more && <span className="text-[9px] leading-[5px]">…</span>}
      </span>
      <span className="h-1 w-full" style={{ background: line ?? 'transparent' }} />
    </span>
  );
}

/** What is at the other end; without a port there, its name has the second line too. */
function DeviceName({ cable }: { cable: Plugged }) {
  const line = 'w-full px-1 text-[11px] font-medium';
  if (cable.port)
    return (
      <span className={`flex ${line}`}>
        <RollText text={cable.device} className="flex-1" />
      </span>
    );
  // As many letters as a narrow port has room for.
  const { first, rest, number } = inTwoLines(cable.device, 9);
  return (
    <>
      <span className={`flex ${line}`}>
        <RollText text={first} className="flex-1" />
      </span>
      <span className={`flex gap-1 ${line}`}>
        {rest && <RollText text={rest} className="flex-1" />}
        <span className="shrink-0">{number}</span>
      </span>
    </>
  );
}
