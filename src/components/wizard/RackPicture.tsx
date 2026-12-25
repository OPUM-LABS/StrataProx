import {
  Ban,
  BatteryCharging,
  Box,
  DatabaseBackup,
  HardDrive,
  Network,
  Server,
  type LucideIcon,
} from 'lucide-react';
import { useEffect, useRef, useState, type PointerEvent as Press, type ReactNode } from 'react';
import {
  isFree,
  nextFree,
  type PlacedDevice,
  type Rack,
  type RackKind,
} from '../../engine/rackPlan.ts';
import { useT } from '../../i18n/index.ts';
import { MIN_BAND, rackRows } from '../../lib/rackRows.ts';
import { Button } from '../ui/Button.tsx';
import { useMoveDevice } from './useMoveDevice.ts';

/** Pixels of one unit. */
const UNIT = 18;
/** Pixels before a press becomes a drag. */
const DRAG_FROM = 5;

/** Room that is taken, by nothing of this project. */
const HATCHED =
  'bg-[repeating-linear-gradient(135deg,transparent_0_5px,rgb(128_128_128/0.28)_5px_6px)]';

const ICON: Record<RackKind, LucideIcon> = {
  ...{ server: Server, storage: HardDrive, backup: DatabaseBackup, switch: Network },
  ...{ ups: BatteryCharging, other: Box, taken: Ban },
};

/**
 * The racks of one room, as seen from the front. A device is dragged to another place, or moved
 * with the arrow keys; a click opens what can be said about it.
 */
export function RackPicture({
  racks,
  chosen,
  onChoose,
  onMoved,
  caption,
}: {
  racks: Rack[];
  chosen: string | null;
  onChoose: (key: string) => void;
  onMoved: (text: string) => void;
  caption: (rack: Rack) => ReactNode;
}) {
  const s = useT().wizard.racks;
  const move = useMoveDevice(onMoved);
  const root = useRef<HTMLDivElement>(null);
  const [every, setEvery] = useState(false);
  const rowsOf = (rack: Rack) => rackRows(rack.units, rack.devices, every);
  const hasBands = racks.some((r) => rackRows(r.units, r.devices, false).bands.some((b) => b.free));
  /** What is dragged, and where it would go. */
  const [held, setHeld] = useState<{ device: PlacedDevice; rack: number; at: number; fits: boolean } | null>(null); // prettier-ignore
  const stopDrag = useRef<(() => void) | null>(null);
  /** The click at the end of a drag is none. */
  const dragged = useRef(false);
  useEffect(() => () => stopDrag.current?.(), []);

  const grab = (device: PlacedDevice) => (down: Press<HTMLElement>) => {
    // A finger scrolls the page: there, the buttons under the picture do it.
    if (down.pointerType === 'touch' || down.button !== 0) return;
    /** Where in the device it was taken, from its lower edge. */
    const offset = down.currentTarget.getBoundingClientRect().bottom - down.clientY;
    let to: { rack: number; at: number; fits: boolean } | null = null;
    let dragging = false;
    dragged.current = false;
    const drag = (e: PointerEvent) => {
      if (!dragging && Math.hypot(e.clientX - down.clientX, e.clientY - down.clientY) < DRAG_FROM)
        return;
      dragging = true;
      dragged.current = true;
      e.preventDefault();
      const frame = document
        .elementsFromPoint(e.clientX, e.clientY)
        .map((el) => el.closest<HTMLElement>('[data-rack]'))
        .find((el) => el && root.current?.contains(el));
      const rack = frame && racks.find((r) => r.id === frame.dataset.rack);
      if (!frame || !rack) {
        to = null;
        setHeld({ device, rack: -1, at: 1, fits: false });
        return;
      }
      const bottom = frame.getBoundingClientRect().bottom;
      const wanted = rowsOf(rack).unitAt((bottom - e.clientY - offset) / UNIT + 0.001);
      const at = Math.min(Math.max(1, wanted), Math.max(1, rack.units - device.units + 1));
      to = { rack: rack.index, at, fits: isFree(rack, at, device.units, device.key) };
      setHeld({ device, ...to });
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
      if (to?.fits) move(device, { rack: to.rack, at: to.at });
    };
    stopDrag.current = stop;
    window.addEventListener('pointermove', drag);
    window.addEventListener('pointerup', drop);
    window.addEventListener('pointercancel', stop);
    window.addEventListener('keydown', escape);
  };

  return (
    <>
      <div
        ref={root}
        className={`grid grid-cols-[repeat(auto-fill,minmax(min(100%,14rem),1fr))] gap-x-6 gap-y-2 ${held ? 'cursor-grabbing select-none' : ''}`}
      >
        {racks.map((rack) => {
          const rows = rowsOf(rack);
          return (
            <figure
              key={rack.id}
              // All stand on the same floor, whatever their height and the text under them.
              className="row-span-2 grid grid-rows-subgrid"
            >
              <div className="flex flex-col gap-2 self-end">
                <figcaption className="text-sm font-medium">{rack.name}</figcaption>
                <div className="flex rounded-sm border-2 border-slate-400 bg-slate-50 p-1 dark:border-slate-600 dark:bg-slate-950">
                  <ol
                    aria-hidden
                    className="w-6 shrink-0 pr-1 text-right font-mono text-[9px] text-slate-500 dark:text-slate-400"
                  >
                    {[...rows.bands].reverse().flatMap((b) =>
                      b.free
                        ? [<li key={b.from} style={{ height: b.height * UNIT }} />]
                        : Array.from({ length: b.units }, (_, i) => {
                            const unit = b.from + b.units - 1 - i;
                            return (
                              <li key={unit} style={{ height: UNIT, lineHeight: `${UNIT}px` }}>
                                {unit}
                              </li>
                            );
                          }),
                    )}
                  </ol>
                  <div
                    data-rack={rack.id}
                    className="relative min-w-0 flex-1"
                    style={{
                      height: rows.height * UNIT,
                      backgroundImage: `repeating-linear-gradient(to bottom, transparent 0 ${UNIT - 1}px, rgb(128 128 128 / 0.22) ${UNIT - 1}px ${UNIT}px)`,
                    }}
                  >
                    {rows.bands
                      .filter((b) => b.free)
                      .map((b) => (
                        <p
                          key={b.from}
                          className="absolute inset-x-0 flex items-center justify-center bg-slate-50 text-[11px] text-slate-600 dark:bg-slate-950 dark:text-slate-400"
                          style={{ bottom: b.bottom * UNIT + 1, height: b.height * UNIT - 1 }}
                        >
                          {s.unitsFree(b.units, b.from, b.from + b.units - 1)}
                        </p>
                      ))}
                    {rack.devices.map((d) => {
                      const Icon = ICON[d.kind];
                      return (
                        <button
                          key={d.key}
                          type="button"
                          data-device={d.key}
                          aria-pressed={chosen === d.key}
                          aria-label={s.deviceAria(d.name, rack.name, d.at, d.at + d.units - 1)}
                          onPointerDown={grab(d)}
                          aria-haspopup="dialog"
                          onClick={(e) => {
                            // By keyboard (no detail) it was not dragged.
                            if (e.detail === 0 || !dragged.current) onChoose(d.key);
                          }}
                          onKeyDown={(e) => {
                            if (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') return;
                            e.preventDefault();
                            const at = nextFree(rack, d, e.key === 'ArrowUp');
                            if (at !== null) move(d, { rack: rack.index, at });
                          }}
                          style={{
                            height: d.units * UNIT - 1,
                            bottom: rows.bottomOf(d.at) * UNIT + 1,
                          }}
                          className={`absolute inset-x-0 flex cursor-grab items-center gap-1.5 overflow-hidden rounded-xs border px-1.5 text-left text-xs focus-visible:z-10 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-accent-500 ${
                            chosen === d.key
                              ? 'border-accent-500 bg-accent-500/20'
                              : d.kind === 'taken'
                                ? `border-dashed border-slate-400 bg-slate-50 text-slate-600 hover:border-accent-500 dark:border-slate-600 dark:bg-slate-950 dark:text-slate-400 ${HATCHED}`
                                : 'border-slate-400 bg-slate-200 hover:border-accent-500 dark:border-slate-600 dark:bg-slate-800'
                          } ${held?.device.key === d.key ? 'opacity-40' : ''}`}
                        >
                          <Icon className="h-3 w-3 shrink-0" aria-hidden />
                          <span className="min-w-0 flex-1 truncate">{d.name}</span>
                          <span className="shrink-0 font-mono text-[10px] text-slate-600 dark:text-slate-400">
                            {d.units} {s.unitShort}
                          </span>
                        </button>
                      );
                    })}
                    {held?.rack === rack.index && (
                      <div
                        aria-hidden
                        className={`pointer-events-none absolute inset-x-0 z-10 rounded-xs border-2 ${
                          held.fits
                            ? 'border-accent-500 bg-accent-500/25'
                            : 'border-red-500 bg-red-500/20'
                        }`}
                        style={{
                          height: Math.max(
                            UNIT / 2,
                            (rows.bottomOf(held.at + held.device.units) - rows.bottomOf(held.at)) *
                              UNIT,
                          ),
                          bottom: rows.bottomOf(held.at) * UNIT,
                        }}
                      />
                    )}
                  </div>
                </div>
              </div>
              {caption(rack)}
            </figure>
          );
        })}
      </div>
      {hasBands && (
        <Button variant="ghost" className="w-fit text-xs!" onClick={() => setEvery(!every)}>
          {every ? s.bandsOn(MIN_BAND) : s.bandsOff}
        </Button>
      )}
    </>
  );
}
