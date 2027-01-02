// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { logoShapes } from '../../lib/logo.ts';

/** The logo of StrataProx in the colours of the page. Its name always stands beside it. */
export function Logo({ className = 'h-7 w-7' }: { className?: string }) {
  const { layers, centre } = logoShapes(false);
  return (
    <svg viewBox="0 0 32 32" className={`shrink-0 ${className}`} aria-hidden>
      <g className="fill-slate-700 dark:fill-slate-300">
        {layers.map((p) => (
          <polygon key={p} points={p} />
        ))}
      </g>
      <g className="fill-accent-500 dark:fill-accent-400">
        {centre.map((p) => (
          <polygon key={p} points={p} />
        ))}
      </g>
    </svg>
  );
}
