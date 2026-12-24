import { TriangleAlert } from 'lucide-react';
import { useEffect, useRef, useState, type CSSProperties, type PointerEvent as Press } from 'react';
import {
  cableName,
  frontOf,
  type FacePort,
  type Plugged,
  type SwitchFace,
} from '../../engine/switchFaces.ts';
import { SPEED_COLOR } from '../../engine/speedColors.ts';
import { useT } from '../../i18n/index.ts';
import { NIC_SPEED_LABEL } from '../../model/derive.ts';

/** Pixels before a press becomes a drag. */
const DRAG_FROM = 5;

/**
 * The front of a switch: the odd ports above, the even ones below. A cable is dragged to another
 * port, or moved with the arrow keys; a click opens what can be said about the port.
 */
export function SwitchFront({
  face,
  chosen,
  onChoose,
  onMove,
}: {
  face: SwitchFace;
  /** Number of the port. */
  chosen: number | null;
  onChoose: (port: number) => void;
  onMove: (cable: Plugged, to: FacePort) => void;
}) {
  const T = useT();
  const s = T.wizard.faces;
  const speed = (p: FacePort) => T.common.num(NIC_SPEED_LABEL[p.speed]);
  const root = useRef<HTMLDivElement>(null);
  const [held, setHeld] = useState<{ from: number; to: number | null } | null>(null);
  const stopDrag = useRef<(() => void) | null>(null);
  /** The click at the end of a drag is none. */
  const dragged = useRef(false);
  useEffect(() => () => stopDrag.current?.(), []);

  const grab = (port: FacePort) => (down: Press<HTMLElement>) => {
    dragged.current = false;
    // A finger scrolls the page: there, the card of the port does it.
    if (!port.cable || down.pointerType === 'touch' || down.button !== 0) return;
    let to: number | null = null;
    const drag = (e: PointerEvent) => {
      if (
        !dragged.current &&
        Math.hypot(e.clientX - down.clientX, e.clientY - down.clientY) < DRAG_FROM
      )
        return;
      dragged.current = true;
      e.preventDefault();
      const el = document
        .elementsFromPoint(e.clientX, e.clientY)
        .find((x) => x instanceof HTMLElement && x.dataset.port && root.current?.contains(x));
      to = el ? Number((el as HTMLElement).dataset.port) : null;
      setHeld({ from: port.number, to: to === port.number ? null : to });
    };
    const stop = () => {
      window.removeEventListener('pointermove', drag);
      window.removeEventListener('pointerup', drop);
      window.removeEventListener('pointercancel', stop);
      window.removeEventListener('keydown', escape);
      stopDrag.current = null;
      setHeld(null);
    };
    const escape = (e: KeyboardEvent) => {
      if (e.key === 'Escape') stop();
    };
    const drop = () => {
      stop();
      if (dragged.current && to !== null && to !== port.number)
        onMove(port.cable!, face.ports[to - 1]!);
    };
    stopDrag.current = stop;
    window.addEventListener('pointermove', drag);
    window.addEventListener('pointerup', drop);
    window.addEventListener('pointercancel', stop);
    window.addEventListener('keydown', escape);
  };

  const blocks = frontOf(face);
  const named = blocks.some((b) => b.name);
  const columnCount = blocks.reduce((n, b) => n + b.columns.length, 0);
  return (
    <div
      ref={root}
      // The ports get narrower first; a wide switch scrolls then.
      style={{ minWidth: `${columnCount * 3.5 + blocks.length * 0.75 + 1}rem` }}
      className={`flex w-full items-end gap-3 rounded-sm border-2 border-slate-400 bg-slate-50 p-3 dark:border-slate-600 dark:bg-slate-950 ${held ? 'cursor-grabbing select-none' : ''}`}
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
                  return (
                    <button
                      key={p.number}
                      type="button"
                      data-port={p.number}
                      aria-pressed={chosen === p.number}
                      aria-haspopup="dialog"
                      aria-label={s.portAria(p.label, c ? cableName(c) : s.free)}
                      title={[p.label, speed(p), c && cableName(c)].filter(Boolean).join(' · ')}
                      onPointerDown={grab(p)}
                      onClick={(e) => {
                        // By keyboard (no detail) it was not dragged.
                        if (e.detail === 0 || !dragged.current) onChoose(p.number);
                      }}
                      onKeyDown={(e) => {
                        const step = { ArrowLeft: -1, ArrowRight: 1 }[e.key];
                        const to = step && c ? face.ports[p.number - 1 + step] : undefined;
                        if (!to) return;
                        e.preventDefault();
                        onMove(c!, to);
                        root.current
                          ?.querySelector<HTMLElement>(`[data-port="${to.number}"]`)
                          ?.focus();
                      }}
                      style={
                        {
                          '--speed': SPEED_COLOR[p.speed].light,
                          '--speed-dark': SPEED_COLOR[p.speed].dark,
                        } as CSSProperties
                      }
                      className={`flex h-14 w-full min-w-0 flex-col items-start overflow-hidden rounded-xs border text-left leading-tight hover:border-accent-500 focus-visible:z-10 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-accent-500 ${
                        held?.to === p.number || chosen === p.number
                          ? 'border-accent-500 bg-accent-500/20'
                          : !c
                            ? 'border-slate-300 dark:border-slate-800'
                            : c.of === 'own'
                              ? 'border-dashed border-slate-400 bg-white dark:border-slate-500 dark:bg-slate-950'
                              : 'border-slate-400 bg-slate-200 dark:border-slate-600 dark:bg-slate-800'
                      } ${c ? 'cursor-grab' : ''} ${held?.from === p.number ? 'opacity-40' : ''}`}
                    >
                      <span
                        aria-hidden
                        className="h-1 w-full shrink-0 bg-(--speed) dark:bg-(--speed-dark)"
                      />
                      <span className="flex w-full items-center justify-between gap-0.5 px-1 pt-0.5 font-mono text-[9px] text-slate-600 dark:text-slate-400">
                        <span>{p.short}</span>
                        <span className="flex items-center gap-0.5">
                          {p.slow && (
                            <TriangleAlert
                              className="h-2.5 w-2.5 shrink-0 text-amber-700 dark:text-amber-400"
                              aria-hidden
                            />
                          )}
                          {p.speed}
                        </span>
                      </span>
                      {c && (
                        <span className="w-full truncate px-1 text-[11px] font-medium">
                          {c.device}
                        </span>
                      )}
                      {c?.port && (
                        <span className="w-full truncate px-1 font-mono text-[10px]">{c.port}</span>
                      )}
                    </button>
                  );
                })}
              </div>
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}
