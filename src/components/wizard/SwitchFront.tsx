import { TriangleAlert } from 'lucide-react';
import { useEffect, useRef, useState, type PointerEvent as Press } from 'react';
import {
  cableName,
  frontRows,
  PER_ROW,
  type FacePort,
  type Plugged,
  type SwitchFace,
} from '../../engine/switchFaces.ts';
import { useT } from '../../i18n/index.ts';
import { NIC_SPEED_LABEL } from '../../model/derive.ts';
import { CABLE_LOOK } from './cableLook.ts';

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
  const t = T.engine.switchFaces;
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

  return (
    <div
      ref={root}
      className={`flex flex-col gap-3 rounded-sm border-2 border-slate-400 bg-slate-50 p-3 dark:border-slate-600 dark:bg-slate-950 ${held ? 'cursor-grabbing select-none' : ''}`}
    >
      {frontRows(face).map(({ group, blocks }, i) => (
        <div key={i} className="flex flex-col gap-1.5">
          <p className="text-xs text-slate-600 dark:text-slate-400">
            {t.group(group.count, T.common.num(NIC_SPEED_LABEL[group.speed]), group.name)}
          </p>
          {blocks.map((rows, k) => (
            <div key={k} className="flex flex-col gap-1">
              {rows.map((row, r) => (
                <div
                  key={r}
                  className="grid gap-1"
                  style={{ gridTemplateColumns: `repeat(${PER_ROW}, minmax(3.6rem, 1fr))` }}
                >
                  {row.map((p) => {
                    const c = p.cable;
                    return (
                      <button
                        key={p.number}
                        type="button"
                        data-port={p.number}
                        aria-pressed={chosen === p.number}
                        aria-haspopup="dialog"
                        aria-label={s.portAria(p.label, c ? cableName(c) : s.free)}
                        title={c ? `${p.label}: ${cableName(c)}` : p.label}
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
                        className={`flex h-12 min-w-0 flex-col items-start overflow-hidden rounded-xs border px-1 py-0.5 text-left leading-tight hover:border-accent-500 focus-visible:z-10 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-accent-500 ${
                          held?.to === p.number || chosen === p.number
                            ? 'border-accent-500 bg-accent-500/20'
                            : c
                              ? CABLE_LOOK[c.of]
                              : 'border-slate-300 dark:border-slate-800'
                        } ${c ? 'cursor-grab' : ''} ${held?.from === p.number ? 'opacity-40' : ''}`}
                      >
                        <span className="flex w-full items-center justify-between gap-0.5 font-mono text-[9px] text-slate-600 dark:text-slate-400">
                          <span className="truncate">{p.short}</span>
                          {p.slow && (
                            <TriangleAlert
                              className="h-2.5 w-2.5 shrink-0 text-amber-700 dark:text-amber-400"
                              aria-hidden
                            />
                          )}
                        </span>
                        {c && (
                          <span className="w-full truncate text-[11px] font-medium">
                            {c.device}
                          </span>
                        )}
                        {c?.port && (
                          <span className="w-full truncate font-mono text-[10px]">{c.port}</span>
                        )}
                      </button>
                    );
                  })}
                </div>
              ))}
            </div>
          ))}
        </div>
      ))}
    </div>
  );
}
