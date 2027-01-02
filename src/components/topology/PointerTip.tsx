// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { useLayoutEffect, useRef } from 'react';
import type { Says } from '../../engine/topologyReach.ts';

const AWAY = 14;

/** What the part under the pointer is, beside the pointer and never under it. */
export function PointerTip({ says, x, y }: { says: Says; x: number; y: number }) {
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const put = (px: number, py: number) => {
      const { offsetWidth: w, offsetHeight: h } = el;
      const left = px + AWAY + w > window.innerWidth - 8 ? px - AWAY - w : px + AWAY;
      const top = py + AWAY + h > window.innerHeight - 8 ? py - AWAY - h : py + AWAY;
      el.style.transform = `translate(${Math.max(8, left)}px, ${Math.max(8, top)}px)`;
    };
    put(x, y);
    const follow = (e: PointerEvent) => put(e.clientX, e.clientY);
    window.addEventListener('pointermove', follow, { passive: true });
    return () => window.removeEventListener('pointermove', follow);
  }, [x, y]);
  return (
    <div
      ref={ref}
      // Screen readers have the names of the parts themselves.
      aria-hidden
      className="pointer-tip pointer-events-none fixed top-0 left-0 z-50 max-w-72 rounded-sm border border-slate-300 bg-white px-2.5 py-1.5 text-[13px] text-slate-800 shadow-lg dark:border-slate-600 dark:bg-slate-800 dark:text-slate-100 print:hidden"
    >
      <p className="font-semibold wrap-anywhere">{says.title}</p>
      {says.lines.map((l) => (
        <p key={l} className="text-slate-600 dark:text-slate-300">
          {l}
        </p>
      ))}
    </div>
  );
}
