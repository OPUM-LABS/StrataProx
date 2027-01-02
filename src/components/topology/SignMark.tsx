// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import type { SignKind } from '../../engine/topologySigns.ts';

/**
 * A sign on a part of the topology. Its shape and symbol tell what it is, on a plate of its own,
 * so it is never taken for the colour of a line.
 */
export function SignMark({ kind, x = 8, y = 8 }: { kind: SignKind; x?: number; y?: number }) {
  const symbol = 'fill-none stroke-white dark:stroke-slate-950';
  return (
    <g transform={`translate(${x} ${y})`}>
      <circle r={8} className="fill-white dark:fill-slate-900" />
      {kind === 'warning' ? (
        <>
          <path d="M0 -6 L6.5 5 H-6.5 Z" className="fill-amber-600 dark:fill-amber-400" />
          <path
            d="M0 -2.2 V1.4 M0 3.2 V3.3"
            className={symbol}
            strokeWidth={1.6}
            strokeLinecap="round"
          />{' '}
          {/* prettier-ignore */}
        </>
      ) : kind === 'critical' ? (
        <>
          <circle r={6.5} className="fill-red-600 dark:fill-red-400" />
          <path
            d="M0 -3.3 V0.8 M0 3.2 V3.3"
            className={symbol}
            strokeWidth={1.7}
            strokeLinecap="round"
          />{' '}
          {/* prettier-ignore */}
        </>
      ) : kind === 'noCable' ? (
        <>
          <circle r={5.5} className="fill-slate-200 dark:fill-slate-700" />
          <path
            d="M-2.6 0 H2.6"
            className="fill-none stroke-slate-600 dark:stroke-slate-300"
            strokeWidth={1.8}
            strokeLinecap="round"
          />
        </>
      ) : (
        <>
          <rect
            x={-6}
            y={-6}
            width={12}
            height={12}
            rx={2}
            className="fill-slate-900 dark:fill-slate-100"
          />{' '}
          {/* prettier-ignore */}
          <path d="M-2.8 -2.8 L2.8 2.8 M2.8 -2.8 L-2.8 2.8" className={symbol} strokeWidth={1.8} strokeLinecap="round" />{' '}
          {/* prettier-ignore */}
        </>
      )}
    </g>
  );
}
