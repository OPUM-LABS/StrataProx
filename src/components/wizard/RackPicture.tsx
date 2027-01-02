// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import type { ReactNode } from 'react';
import { nextFree, type PlacedDevice, type Rack } from '../../engine/rackPlan.ts';
import { useT } from '../../i18n/index.ts';
import type { RackRows } from '../../lib/rackRows.ts';
import { deviceField } from './deviceField.ts';
import { DEVICE_ICON } from './deviceIcon.ts';
import { UNIT, type DeviceDrag } from './useDeviceDrag.ts';

/** Room that is taken, by nothing of this project. */
const HATCHED =
  'bg-[repeating-linear-gradient(135deg,transparent_0_5px,rgb(128_128_128/0.28)_5px_6px)]';

/**
 * The racks of one room, as seen from the front. A device is dragged to another place, or moved
 * with the arrow keys; a click opens what can be said about it.
 */
export function RackPicture({
  racks,
  rowsOf,
  chosen,
  drag: { held, grab, isClick },
  onChoose,
  onStep,
  caption,
}: {
  racks: Rack[];
  rowsOf: (rack: Rack) => RackRows;
  chosen: string | null;
  drag: DeviceDrag;
  onChoose: (key: string) => void;
  /** With the arrow keys to the next free place. */
  onStep: (device: PlacedDevice, rack: Rack, at: number) => void;
  caption: (rack: Rack) => ReactNode;
}) {
  const s = useT().wizard.racks;
  return (
    <div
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
                    const Icon = DEVICE_ICON[d.kind];
                    return (
                      <button
                        key={d.key}
                        type="button"
                        data-device={d.key}
                        data-field={deviceField(d.key)}
                        aria-pressed={chosen === d.key}
                        aria-label={s.deviceAria(d.name, rack.name, d.at, d.at + d.units - 1)}
                        onPointerDown={grab(d)}
                        aria-haspopup="dialog"
                        onClick={(e) => {
                          if (isClick(e.detail)) onChoose(d.key);
                        }}
                        onKeyDown={(e) => {
                          if (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') return;
                          e.preventDefault();
                          const at = nextFree(rack, d, e.key === 'ArrowUp');
                          if (at !== null) onStep(d, rack, at);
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
                  {held?.rack === rack.id && (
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
  );
}
