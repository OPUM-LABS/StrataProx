// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { useState, type ReactNode } from 'react';
import type { TrendPoint } from '../../engine/readHistory.ts';

/**
 * The latest value, and under it a small line of the value over the days. On hover the line
 * marks a day and its value takes the place of the latest one.
 */
export function Sparkline({
  points,
  value,
  label,
  from,
  to,
}: {
  points: TrendPoint[];
  value: ReactNode;
  label: (p: TrendPoint) => string;
  from?: number;
  to?: number;
}) {
  const [hover, setHover] = useState<number | null>(null);
  if (points.length === 0 || value === null) return <span>–</span>;
  const w = 120;
  const h = 36;
  const pad = 4;
  const values = points.map((p) => p.value);
  const low = Math.min(from ?? Infinity, ...values);
  const high = Math.max(to ?? -Infinity, ...values, low + 1e-9);
  const x = (i: number) =>
    points.length === 1 ? w / 2 : pad + (i / (points.length - 1)) * (w - 2 * pad);
  const y = (v: number) => h - pad - ((v - low) / (high - low)) * (h - 2 * pad);
  const path = points.map((p, i) => `${i ? 'L' : 'M'}${x(i)},${y(p.value)}`).join(' ');
  const shown = hover ?? points.length - 1;
  return (
    <div className="flex flex-col gap-0.5">
      <span className="tabular-nums">
        {hover !== null ? (
          <span className="text-xs text-slate-700 dark:text-slate-300">
            {label(points[hover]!)}
          </span>
        ) : (
          value
        )}
      </span>
      <svg
        width={w}
        height={h}
        viewBox={`0 0 ${w} ${h}`}
        role="img"
        aria-label={`${label(points[0]!)} … ${label(points.at(-1)!)}`}
        className="shrink-0 text-accent-600 dark:text-accent-400"
        onMouseLeave={() => setHover(null)}
        onMouseMove={(e) => {
          const box = e.currentTarget.getBoundingClientRect();
          const at = ((e.clientX - box.left) / box.width) * w;
          let best = 0;
          points.forEach((_, i) => {
            if (Math.abs(x(i) - at) < Math.abs(x(best) - at)) best = i;
          });
          setHover(best);
        }}
      >
        <line
          x1={pad}
          x2={w - pad}
          y1={h - pad}
          y2={h - pad}
          className="stroke-slate-200 dark:stroke-slate-800"
          strokeWidth={1}
        />
        <path d={path} fill="none" stroke="currentColor" strokeWidth={2} strokeLinejoin="round" />
        {hover !== null && (
          <line
            x1={x(hover)}
            x2={x(hover)}
            y1={pad / 2}
            y2={h - pad}
            className="stroke-slate-400 dark:stroke-slate-500"
            strokeWidth={1}
          />
        )}
        <circle
          cx={x(shown)}
          cy={y(points[shown]!.value)}
          r={3}
          fill="currentColor"
          className="stroke-white dark:stroke-slate-950"
          strokeWidth={2}
        />
      </svg>
    </div>
  );
}
