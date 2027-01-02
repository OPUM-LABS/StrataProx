// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { useEffect, useRef, useState, type PointerEvent as Press, type RefObject } from 'react';
import { isFree, type Rack, type RackDevice } from '../../engine/rackPlan.ts';
import type { RackRows } from '../../lib/rackRows.ts';
import type { RackPlace, ServerRoom } from '../../model/schema.ts';

/** Pixels of one unit. */
export const UNIT =
  typeof window !== 'undefined' && window.matchMedia?.('(pointer: coarse)').matches ? 30 : 18;
/** Pixels before a press becomes a drag. */
const DRAG_FROM = 5;

/** What is dragged, and where it would go. */
export interface Held {
  device: RackDevice;
  /** The room under the pointer. */
  room: ServerRoom | null;
  /** The rack there, and the unit. */
  rack: string | null;
  at: number;
  fits: boolean;
}

/**
 * Drags a device over the room cards: to a unit of any rack, or simply into the other room. With
 * a finger the page scrolls instead; the buttons of a clicked device do the same.
 */
export function useDeviceDrag({
  root,
  racks,
  rowsOf,
  fixed,
  onDrop,
}: {
  root: RefObject<HTMLElement | null>;
  racks: readonly Rack[];
  rowsOf: (rack: Rack) => RackRows;
  /** It cannot leave its room. */
  fixed: (key: string) => boolean;
  onDrop: (device: RackDevice, to: { room: ServerRoom; place?: RackPlace }) => void;
}) {
  const [held, setHeld] = useState<Held | null>(null);
  const stopDrag = useRef<(() => void) | null>(null);
  /** The click at the end of a drag is none. */
  const dragged = useRef(false);
  useEffect(() => () => stopDrag.current?.(), []);

  const grab = (device: RackDevice) => (down: Press<HTMLElement>) => {
    if (down.pointerType === 'touch' || down.button !== 0) return;
    /** Where in the device it was taken, from its lower edge. */
    const offset = Math.min(
      device.units * UNIT,
      down.currentTarget.getBoundingClientRect().bottom - down.clientY,
    );
    let to: Held | null = null;
    let dragging = false;
    dragged.current = false;
    const under = (e: PointerEvent, what: string) =>
      document
        .elementsFromPoint(e.clientX, e.clientY)
        .map((el) => el.closest<HTMLElement>(`[${what}]`))
        .find((el) => el && root.current?.contains(el));
    const drag = (e: PointerEvent) => {
      if (!dragging && Math.hypot(e.clientX - down.clientX, e.clientY - down.clientY) < DRAG_FROM)
        return;
      dragging = true;
      dragged.current = true;
      e.preventDefault();
      const room = (under(e, 'data-room')?.dataset.room as ServerRoom | undefined) ?? null;
      const other = room !== null && room !== device.room;
      const frame = under(e, 'data-rack');
      const rack = frame && racks.find((r) => r.id === frame.dataset.rack);
      if (!frame || !rack)
        to = { device, room, rack: null, at: 1, fits: other && !fixed(device.key) };
      else {
        const bottom = frame.getBoundingClientRect().bottom;
        const wanted = rowsOf(rack).unitAt((bottom - e.clientY - offset) / UNIT + 0.001);
        const at = Math.min(Math.max(1, wanted), Math.max(1, rack.units - device.units + 1));
        const fits = isFree(rack, at, device.units, device.key) && !(other && fixed(device.key));
        to = { device, room, rack: rack.id, at, fits };
      }
      setHeld(to);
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
      if (!to?.fits || to.room === null) return;
      const rack = racks.find((r) => r.id === to!.rack);
      onDrop(device, {
        room: to.room,
        ...(rack ? { place: { rack: rack.index, at: to.at } } : {}),
      });
    };
    stopDrag.current = stop;
    window.addEventListener('pointermove', drag);
    window.addEventListener('pointerup', drop);
    window.addEventListener('pointercancel', stop);
    window.addEventListener('keydown', escape);
  };
  /** By keyboard (no detail) it was not dragged. */
  const isClick = (detail: number) => detail === 0 || !dragged.current;
  return { held, grab, isClick };
}
export type DeviceDrag = Pick<ReturnType<typeof useDeviceDrag>, 'held' | 'grab' | 'isClick'>;
