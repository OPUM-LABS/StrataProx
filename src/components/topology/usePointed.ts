// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { useEffect, useMemo, useRef, useState, type FocusEvent, type PointerEvent } from 'react';
import type { Topology } from '../../engine/topology.ts';
import { useHighlight } from '../../store/highlightStore.ts';

/** What to tell, where the pointer was then; `sign` = the text of a mark on the part. */
export interface Tip {
  key: string;
  sign: string | null;
  x: number;
  y: number;
}

/** Between two parts the drawing does not flash back for a moment. */
const LET_GO_MS = 120;
/** Somebody only passing over the drawing reads nothing. */
const TELL_MS = 350;

const partOf = (el: Element): Element | null =>
  el.closest('[data-part]') ?? (el.matches('a') ? el.querySelector('[data-part]') : null);

/**
 * The part of the drawing under the pointer, or with the focus of the keyboard, and the one its
 * label is about, which comes a moment later. The port overview follows.
 */
export function usePointed(topo: Topology) {
  const { point, show } = useHighlight();
  const [over, setOver] = useState<string | null>(null);
  const [focused, setFocused] = useState<string | null>(null);
  const [tip, setTip] = useState<Tip | null>(null);
  const at = useRef({ x: 0, y: 0 });
  const timers = useRef<{ go?: number; tell?: number }>({});
  const now = useRef<string | null>(null);
  useEffect(() => {
    const t = timers.current;
    return () => {
      window.clearTimeout(t.go);
      window.clearTimeout(t.tell);
      point(null);
      show(null);
    };
  }, [point, show]);

  const handlers = useMemo(() => {
    const t = timers.current;
    /** What is the same in the port overview: a network, or the one traffic of a storage. */
    const share = (key: string | null) => {
      const link =
        topo.edges.find((e) => e.id === key)?.link ??
        topo.lanes.find((l) => l.id === key)?.link ??
        (key?.startsWith('port:') ? key.split(':').slice(2).join(':') : undefined) ??
        topo.boxes.flatMap((b) => b.front?.parts ?? []).find((p) => p.key && p.key === key)?.link;
      const as = topo.boxes.find((b) => b.id === key)?.uses?.as ?? [];
      point(link ?? null);
      show(!link && as.length === 1 ? as[0]! : null);
    };
    const go = (key: string | null, telling: boolean, sign: string | null = null) => {
      const id = key && `${key} ${sign}`;
      if (id === now.current) return;
      now.current = id;
      window.clearTimeout(t.go);
      window.clearTimeout(t.tell);
      setTip(null);
      const set = () => {
        setOver(key);
        share(key);
      };
      if (key === null) t.go = window.setTimeout(set, LET_GO_MS);
      else set();
      if (key !== null && telling)
        t.tell = window.setTimeout(() => setTip({ key, sign, ...at.current }), TELL_MS);
    };
    return {
      onPointerOver: (e: PointerEvent) => {
        at.current = { x: e.clientX, y: e.clientY };
        const el = e.target as Element;
        // A finger covers what it points at, and has no way to leave it.
        go(
          partOf(el)?.getAttribute('data-part') ?? null,
          e.pointerType === 'mouse',
          el.closest('[data-sign]')?.getAttribute('data-sign'),
        );
      },
      onPointerMove: (e: PointerEvent) => {
        at.current = { x: e.clientX, y: e.clientY };
      },
      onPointerLeave: () => go(null, false),
      onFocus: (e: FocusEvent) => {
        // Only of the keyboard: after a click the pointer tells.
        if (e.target.matches(':focus-visible'))
          setFocused(partOf(e.target)?.getAttribute('data-part') ?? null);
      },
      onBlur: () => setFocused(null),
    };
  }, [topo, point, show]);
  return { key: over ?? focused, tip, handlers };
}
